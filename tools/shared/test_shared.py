"""Run in this folder with: python3 -m unittest"""

import datetime
import io
import os
import sys
import tempfile
import unittest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from tool_kit import (Problem, address_columns, find_column, read_date, read_table, same_words,
                      street_key, home_key, write_table)


class Files(unittest.TestCase):
    def setUp(self):
        self.folder = tempfile.TemporaryDirectory()
        self.addCleanup(self.folder.cleanup)

    def file(self, content, name="homes.csv"):
        path = os.path.join(self.folder.name, name)
        with open(path, "wb") as handle:
            handle.write(content if isinstance(content, bytes) else content.encode("utf-8"))
        return path

    def rows(self, content):
        return read_table(self.file(content)).rows


class ReadTable(Files):
    def test_excel_file_with_bom_windows_lines_and_quoted_commas(self):
        rows = self.rows(b'\xef\xbb\xbfAddress,City\r\n"1 Example Lane, Apt 2",Sampletown\r\n')
        self.assertEqual([(r.number, dict(r)) for r in rows],
                         [(2, {"Address": "1 Example Lane, Apt 2", "City": "Sampletown"})])

    def test_row_numbers_match_excel_with_blank_rows_and_line_breaks_in_cells(self):
        rows = self.rows('Address,Note\r\n1 Example Lane,"two\r\nlines"\r\n,\r\n\r\n2 Example Lane,x\r\n')
        self.assertEqual([r.number for r in rows], [2, 5])

    def test_other_ways_excel_saves(self):
        for content in ("A;B\r\n1;2\r\n", "A\tB\r\n1\t2\r\n", "sep=;\r\nA;B\r\n1;2\r\n",
                        "A\tB\r\n1\t2\r\n".encode("utf-16"), "A,B\r1,2\r"):
            with self.subTest(content):
                self.assertEqual(dict(self.rows(content)[0]), {"A": "1", "B": "2"})
        self.assertEqual(self.rows("A\r\nPe\xf1a\r\n".encode("cp1252"))[0]["A"], "Pe\xf1a")

    def test_problems_name_the_row(self):
        for content, words in (
                ("Address,City\n1 Example Lane, Apt 2,Sampletown\n", "row 2"),
                ('A,B\n1,2\n"3,4\n', "quotation mark"),
                ("A,a \n1,2\n", "twice"),
                ("", "empty"), ("A,B\n", "no rows"),
                (b"PK\x03\x04zzz", "Excel workbook"),
                ("A,B\n1,\x002\n", "damaged")):
            with self.subTest(content):
                with self.assertRaises(Problem) as caught:
                    self.rows(content)
                self.assertIn(words, str(caught.exception))

    def test_missing_file(self):
        with self.assertRaises(Problem):
            read_table(os.path.join(self.folder.name, "nope.csv"))

    def test_empty_columns_at_the_right_are_ignored(self):
        self.assertEqual(dict(self.rows("A,,\n1,,\n")[0]), {"A": "1"})

    def test_write_then_read(self):
        path = os.path.join(self.folder.name, "new", "a.csv")
        write_table(path, ["A", "B"], [{"A": 'x "y", z', "B": "Pe\xf1a"}])
        with open(path, "rb") as handle:
            self.assertTrue(handle.read().startswith(b"\xef\xbb\xbfA,B\r\n"))
        self.assertEqual(dict(read_table(path).rows[0]), {"A": 'x "y", z', "B": "Pe\xf1a"})


class Columns(unittest.TestCase):
    def test_finds_by_usual_names(self):
        self.assertEqual(find_column(["ID", "Yr_Built"], "year built"), "Yr_Built")
        self.assertIsNone(find_column(["Mailing Address"], "address"))


class Dates(unittest.TestCase):
    def test_what_excel_and_counties_write(self):
        day = datetime.date(2019, 3, 4)
        for text in ("2019-03-04", "3/4/2019", "03/04/19", "2019-03-04 00:00:00", "3/4/2019 12:00:00 AM",
                     "4-Mar-19", "4-Mar-2019", "March 4, 2019", "Mar 4 2019", "20190304", "43528",
                     "2019-03-04T10:11:12.123Z", "3-4-2019"):
            with self.subTest(text):
                self.assertEqual(read_date(text), day)

    def test_two_digit_years_and_nonsense(self):
        self.assertEqual(read_date("3/4/87"), datetime.date(1987, 3, 4))
        for text in ("soon", "25/12/2019", "13/45/2019", "2019-02-30", "#######"):
            with self.subTest(text), self.assertRaisesRegex(ValueError, "month first"):
                read_date(text)


class Addresses(unittest.TestCase):
    def test_same_home_written_differently(self):
        groups = [
            ["12 North Example Street", "12 n. example st.", "012  N EXAMPLE ST", "12 N Example Str"],
            ["12 Example Lane Apt 3B", "12 Example Ln #3B", "12 Example Ln., Unit 3-B",
             "12 Example Ln Apt. #3b", "12 Example Ln # 3 B"],
            ["1 O'Example Court", "1 OExample Ct", "1 O\u2019Example Ct"],
            ["5 First Avenue NW", "5 1st Ave Northwest", "5 1st Ave N.W."],
            ["7 Mount Example Terrace", "7 Mt. Example Ter"],
        ]
        for group in groups:
            with self.subTest(group[0]):
                self.assertEqual(len({street_key(text) for text in group}), 1,
                                 [street_key(text) for text in group])

    def test_different_homes_stay_different(self):
        homes = ["12 Example Lane", "12 Example Court", "21 Example Lane", "12 Example Lane Apt 3",
                 "12 Example Lane Apt 4", "12 N Example Lane", "12 S Example Lane", "12A Example Lane"]
        self.assertEqual(len({street_key(text) for text in homes}), len(homes))

    def key(self, **row):
        return home_key(row, address_columns(list(row)))

    def test_unit_in_its_own_column(self):
        self.assertEqual(self.key(Address="12 Example Ln", Unit="3", Zip="00001"),
                         self.key(Address="12 Example Lane #3", Zip="00001-1234"))
        self.assertEqual(self.key(Address="12 Example Ln", Unit="Apt 3", Zip="00501"),
                         self.key(Address="12 Example Lane #3", Zip="501"))

    def test_unit_given_twice(self):
        self.assertEqual(self.key(Address="12 Example Ln Apt 3", Unit="3", Zip="00001"),
                         self.key(Address="12 Example Lane #3", Zip="00001"))

    def test_whole_address_in_one_cell(self):
        self.assertEqual(self.key(Address="12 Example Lane, Apt 3, Sampletown, MD 00001"),
                         self.key(Address="12 Example Ln #3", City="sampletown", State="MD", Zip="00001"))
        self.assertEqual(self.key(Address="12 Example Lane, Sampletown, Maryland 00001-1234"),
                         self.key(Address="12 Example Ln", City="sampletown", State="MD", Zip="00001"))

    def test_zip_or_city_is_needed(self):
        for row in ({"Address": "12 Example Lane"}, {"Address": "", "Zip": "00001"},
                    {"Address": "12 Example Lane", "Zip": "#N/A"}, {"Address": "#N/A", "Zip": "00001"}):
            with self.subTest(row), self.assertRaises(ValueError):
                self.key(**row)

    def test_a_unit_that_excel_made_a_decimal_number(self):
        self.assertEqual(self.key(Address="12 Example Ln", Unit="3.0", Zip="00001"),
                         self.key(Address="12 Example Ln", Unit="3", Zip="00001"))

    def test_a_street_without_a_house_number_is_not_a_home(self):
        with self.assertRaisesRegex(ValueError, "house number"):
            self.key(Address="Example Lane", Zip="00001")

    def test_same_street_in_two_zips(self):
        self.assertNotEqual(self.key(Address="1 Example Ln", Zip="00001"),
                            self.key(Address="1 Example Ln", Zip="00002"))

    def test_same_words(self):
        self.assertEqual(same_words("Prince Example's  County"), same_words("prince example\u2019s"))


class Quirks(unittest.TestCase):
    def read(self, text):
        with tempfile.TemporaryDirectory() as folder:
            path = os.path.join(folder, "file.csv")
            with open(path, "w", encoding="utf-8", newline="") as handle:
                handle.write(text)
            return read_table(path)

    def test_a_title_above_the_column_names(self):
        for text in ("Homes, July\n", "Homes for July,,\n\n"):
            with self.subTest(text), self.assertRaises(Problem) as caught:
                self.read('"%s"' % text.strip() + "\nAddress,Zip\n1 Example Lane,00001\n")
            self.assertIn("title", str(caught.exception))

    def test_a_zip_written_as_a_formula_to_keep_its_zeros(self):
        self.assertEqual(self.read('Address,Zip\n1 Example Lane,="00001"\n').rows[0]["Zip"], "00001")


if __name__ == "__main__":
    unittest.main()

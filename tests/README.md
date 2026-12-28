# Checks for the gift page

Nothing in this folder is loaded by the page. Run these from the main folder, with Node 20 or later
and Playwright installed.

| Command | What it does |
| --- | --- |
| `node --test tests/*.test.mjs` | Walks through the page the way a homeowner would, on six screen sizes. About three minutes |
| `node --test tests/stage.test.mjs` | Only the live window: how its parts move, the glass, the views and the sound. Half a minute |
| `node --test tests/house.test.mjs` | Only the whole house around the window, in 3D and on pictures. A minute |
| `node tests/look.mjs` | Saves pictures of every step in `tests/shots/`, for a person to look at |
| `node tests/check-staged.mjs` | Stops a commit that has customer data or a password in it |

To run the last one by itself before every commit, once per copy of the repository:

    git config core.hooksPath .githooks

The page tests send nothing anywhere: requests are caught before they leave the browser. Most use the
still pictures, because live 3D is very slow on a computer without a graphics chip. One goes through
live 3D. **How smoothly the 3D runs can only be judged on a real phone.**

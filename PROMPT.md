# PROMPT.md — the requests sent to the assistant, word for word

## Request 1 — implement the tests

```text
Implement the lost-and-found API in this folder.

The specification you implement is the folder test/ (the commit tagged "tests").
brief-ia6.md, rules R1-R13, gives the reasons behind those tests. Where a test
and anything else disagree - the brief, the README, a comment, your own idea of
what is usual - the test wins. All 69 tests fail now, because the starter has
only GET /api/health.

Change files in src/ only (src/app.js, src/server.js, and new files in src/ if
that is clearer).

Do not touch: test/, tools/, src/data.js, package.json (and package-lock.json),
brief-ia6.md. Add no new dependency: only Express 5, Multer 2 and Node's
built-in modules.

If you think a test is wrong - it asks for something R1-R13 do not say, or two
tests cannot both pass - stop and ask me. Name the test and the rule. Do not
edit, delete, skip, "todo" or loosen a test, and do not write code that detects
the tests (NODE_ENV, the test key, the test file names).

Done means both of these:
  npm test                          -> every test passes: fail 0, skipped 0, todo 0
  node tools/tests-unchanged.mjs    -> 0 FAIL line(s)
Run both and show me their last lines. Do not commit; I commit your change.
```

## Request 2 — an upload with an empty file name

Sent to the same assistant, as a follow-up to Request 1.

```text
I ran `npm test` with the new file test/more.test.js (committed, not yours to
change): both of its tests fail with 400 VALIDATION - a real PNG sent with
filename="" should answer 200, because R11 says the file name is ignored, and
262,145 bytes sent with filename="" should answer 413 TOO_LARGE (R12); fix this
in src/ only, with the same limits as Request 1 (no new dependency, do not touch
test/, tools/, src/data.js or package.json, stop and ask if a test seems wrong),
until npm test shows fail 0, skipped 0, todo 0 and
node tools/tests-unchanged.mjs shows 0 FAIL line(s); do not commit.
```

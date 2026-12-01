# AI-LOG.md

Tool for every entry: Claude Code, model Claude Sonnet 5.5, on 2026-12-01.

Two assistant contexts were used:

- **Main session**: received the assignment from me, drafted the tests, wrote the
  text of PROMPT.md, made the commits, ran the checks, and drafted this log and
  the self-assessment.
- **Implementer**: a fresh `general-purpose` subagent. Its task for Request 1 was
  the PROMPT.md block and nothing else; it had not taken part in drafting the
  tests. Request 2 was a follow-up message to the same subagent. I chose this way
  of sending the requests when the main session asked me. The main session sent
  them; I did not type them into the subagent myself.

## Entry 0 — draft of the tests (main session)

**Request:** my first message, with the rubric, the session 9 slides and the
starter folder attached: the text of the assignment ("Individual assignment, 2%
of the course, 100 points. Rubric attached — read it before you start. Start from
ia6-starter.zip ... Tests first, code second: write the tests in test/ from the
rules, see every one of them fail on the starter, commit only test/ and tag that
commit tests — before any route exists. Then give the tests to your assistant in
PROMPT.md ...").

**Result:** commit `bcf3a61`, tag `tests`: 69 tests in 7 files and a shared
`test/support.js`; each of R1–R13 has at least two tests named after it.

**Changed:**
- The first attempt to write all the files was one shell command that was too long
  for Windows. Nothing ran. The files were then written in several commands.
- In that first draft, the R11 "second photo replaces the first" test skipped its
  "old file is gone" check in one case, because the other item held the same
  JPEG bytes. Before the commit, the other item got different bytes and the
  condition was removed.

**Rejected / left out on purpose (R1–R13 do not settle it, or the test would be
fragile):** a repeated `?status=a&status=b`; a valid-JSON body that is not an
object (`5`, `[]`); whitespace other than spaces in trimming; the default port
3001 (it may be busy on the marking machine).

**Checked with:** `npm test` on the starter: 69 tests, 0 pass, 69 fail. A small
custom reporter showed the cause of all 69 is `ERR_ASSERTION` (no crash, no
import error). `node tools/tests-unchanged.mjs`: `0 FAIL line(s)`. The same red
result came again from a clean clone checked out at `tests`. No correct server
existed at that point, so the tests were only read against the rules, not run
green, before the tag.

## Entry 1 — Request 1, implement the tests (implementer)

**Request:** PROMPT.md, "Request 1", committed first in `bc57886`.

**Result:** commit `a985741`: `src/app.js`, `src/server.js`, and new
`errors.js`, `validate.js`, `items.js`, `photos.js`. It reported no test it
thought was wrong.

**Checked with (main session, before the commit):** `npm test`: 69 pass, 0 fail,
0 skipped, 0 todo. `tests-unchanged`: `0 FAIL line(s)`. `git diff bb3a0c2` on
`tools`, `test/helpers.js`, `test/fixtures`, `src/data.js`, `package.json`,
`package-lock.json`, `brief-ia6.md`, `README.md`: empty. Read the whole diff: only
allowed fields are copied in PATCH, the key is checked before the item and the
file, no code looks for the tests.

**Changed:** nothing by hand.

**What it got wrong, and what caught it:** all 69 tests were green, but a valid
PNG sent with `filename=""` got 400, against R11 (the name is ignored), and
262,145 bytes sent that way got 400 instead of 413 (R12). The implementer said in
its report that it suspected this from Multer's source but had not sent it. A
script sending a hand-built multipart body confirmed both. No tagged test caught
it. I added `test/more.test.js`, saw both tests fail (69 pass, 2 fail) and
committed it alone (`0a93162`) before asking for the fix.

**Also seen with the same script, not fixed (known limits):** more than 20 text
fields or more than 10 files in one upload gets 400, even with one valid photo
among text fields, and even if a file is too large; a JSON body over 100 KB gets
413, even if the large part is a field R7 says to ignore.

## Entry 2 — Request 2, an upload with an empty file name (implementer)

**Request:** PROMPT.md, "Request 2", committed first in `d966f38`.

**Result:** commit `b0db4ba`, `src/photos.js` only. Before Multer parses the form,
the server gives a placeholder name to a file part that has none or `""`.

**What was wrong in my request and my test:** Request 2 says the two tests in
`test/more.test.js` send `filename=""`. They do not. For the name `''`, Node's
`FormData` leaves the `filename` parameter out, so they send a part with only
`name="photo"` and a `Content-Type`. The literal `filename=""` had been sent only
by the hand-built script. The implementer noticed this, and reported that its
first fix passed all 71 tests while the literal form still got 400. The main
session printed the `FormData` bytes and confirmed what the tests send. PROMPT.md
is left as it was sent.

**Open point:** by the usual multipart convention a part without `filename` can
be read as a text field, and Multer on its own does so. So the two tests in
`more.test.js` rest on a debatable reading of "file"; a server using plain Multer
would answer 400 to them. The tagged tests do not depend on this.

**Checked with:** `npm test`: 71 pass, 0 fail, 0 skipped, 0 todo.
`tests-unchanged`: `0 FAIL line(s)`. Protected files unchanged. Raw requests:
`filename=""` gets 200, and 413 when too large; a 10 MB file gets 413; a dropped
upload leaves the server running with nothing stored; a quoted boundary works;
downloaded bytes equal the bytes sent. No automated test sends the literal
`filename=""`.

**Accepted with these costs:** about 55 lines of custom handling of multipart
headers in front of Multer (more fragile than Multer alone); a 4 MiB cap on the
whole form (413 above it); a text field that declares a `Content-Type` now counts
as a file.

## After the code — checking what the tagged tests catch (main session, no new request)

In a scratch clone (not part of this folder), 21 copies of the server were made,
each with one rule broken (for example: a default desk key, an id made from the
item count, PATCH copying the whole body, a 1 MB limit, trusting the declared
MIME type). The tagged tests passed 69/69 on the unbroken copy and failed on all
21 broken ones. These copies are our own, not the 13 used for marking.

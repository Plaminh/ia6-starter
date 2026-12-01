# SELF_ASSESSMENT_REPORT.md

| # | Criterion | Max | Claimed | Evidence |
|---|---|---|---|---|
| 1 | Tests are right | 15 | 14 | Commit `bcf3a61` (tag `tests`): 69 tests; every rule R1–R13 has at least two tests named `R<n> …`; no skip/only/todo (`tests-unchanged`: 0 FAIL). All 69 pass on the server of the last commit. That server was built to these tests, so this does not prove they pass on the marking server. |
| 2 | Tests catch broken servers | 25 | 23 | 21 of 21 deliberately broken copies of our server fail at least one tagged test; unbroken copy 69/69 (AI-LOG.md, last section). The 13 marking copies are unknown. |
| 3 | Server follows the brief | 20 | 20 | `npm test` on the last code commit `b0db4ba`: 71 pass, 0 fail, 0 skipped, 0 todo; extra raw requests (AI-LOG.md, entries 1 and 2). `src/data.js` and `package.json` unchanged. The 28 marking checks are unknown; see the limits below. |
| 4 | Tests first, code second | 20 | 19 | `git log --reverse --name-only`: starter `bb3a0c2` → tests `bcf3a61` (only `test/`) → PROMPT `bc57886` → code `a985741` → new test `0a93162` → PROMPT `d966f38` → code `b0db4ba`. At the tag: 0 pass, 69 fail, all assertions. `node tools/tests-unchanged.mjs`: 0 FAIL line(s). `tools/`, helpers and fixtures unchanged. |
| 5 | PROMPT.md | 10 | 9 | Request 1 has: tests as the specification and winning, the do-not-touch list, no new dependency, stop and ask, the definition of done. Request 2 says what was run, what was seen and the rule, but wrongly says the new tests send `filename=""` (AI-LOG.md, entry 2). |
| 6 | AI-LOG.md | 10 | 9 | One entry per request, the test draft included, with what was wrong and what caught it; matches PROMPT.md and the history. |
| | **Total** | **100** | **94** | |

## What I did not manage

- The tests could not be run against an independent correct server.
- Known limits of the server: an upload with more than 20 text fields or more
  than 10 files gets 400 (also when a file is too large, where R12 asks for 413);
  a JSON body over 100 KB gets 413, even if only an ignored field is large; an
  upload form over 4 MiB gets 413 whatever it holds.
- No automated test sends a literal `filename=""`; it was checked by a raw
  request only. The two tests in `test/more.test.js` really send a file part with
  no `filename` at all, and treating that as a file is debatable.
- The file-name handling added by Request 2 is custom code in front of Multer
  (`src/photos.js`).

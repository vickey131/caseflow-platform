# Git Bisect – Regression Investigation

## 1. Objective

Identify the regression introduced between `v1.0.0` (good) and `v1.1.0` (bad) using automated Git bisect.

## 2. Test execution

Command:

```bash
node test/check.js
```

The test failed at HEAD with the following assertion:

```text
AssertionError [ERR_ASSERTION]: Expected values to be strictly equal:

12 !== 8
```

## 3. Bisect execution

Commands:

```bash
git bisect start v1.1.0 v1.0.0
git bisect run node test/check.js
```

## 4. Bisect log

# bad: [e55078e8754625631cbab19463787e32220828b1] docs: update notes (40)
# good: [c818b4eb5e46d3f677406037286d4731e869bc49] feat(sla): add SLA hours and breach check
git bisect start 'v1.1.0' 'v1.0.0'
# bad: [e48f885913fcc9e97b0ed9a918e5c28d9d3ca6e4] docs: update notes (20)
git bisect bad e48f885913fcc9e97b0ed9a918e5c28d9d3ca6e4
# good: [f0af5eedb46c2db4bde704308416071ac682f51c] docs: update notes (10)
git bisect good f0af5eedb46c2db4bde704308416071ac682f51c
# bad: [2121c2a004d29cef2edabe30e8aacbd1a42bbbd9] docs: update notes (15)
git bisect bad 2121c2a004d29cef2edabe30e8aacbd1a42bbbd9
# good: [98b223c6f5a0edf398b8e15bd2d1626417b7bb4d] docs: update notes (12)
git bisect good 98b223c6f5a0edf398b8e15bd2d1626417b7bb4d
# bad: [1368ebaa4d0832dea8831e9b071c21b9a576e5a3] refactor(sla): extract SLA table
git bisect bad 1368ebaa4d0832dea8831e9b071c21b9a576e5a3
# good: [38761f33f66bca4efa756c7f1c0218ca92f72c64] docs: update notes (13)
git bisect good 38761f33f66bca4efa756c7f1c0218ca92f72c64
# first bad commit: [1368ebaa4d0832dea8831e9b071c21b9a576e5a3] refactor(sla): extract SLA table

## 5. Bisect run

D:\Dev\innovations-lab\ticket-management-system\Exercise\git-practice\bisect-hunt>node test/check.js
node:assert:152
  throw new AssertionError(obj);
  ^

AssertionError [ERR_ASSERTION]: Expected values to be strictly equal:

12 !== 8

    at Object.<anonymous> (D:\Dev\innovations-lab\ticket-management-system\Exercise\git-practice\bisect-hunt\test\check.js:5:8)
    at Module._compile (node:internal/modules/cjs/loader:1830:14)
    at Object..js (node:internal/modules/cjs/loader:1961:10)
    at Module.load (node:internal/modules/cjs/loader:1553:32)
    at Module._load (node:internal/modules/cjs/loader:1355:12)
    at wrapModuleLoad (node:internal/modules/cjs/loader:255:19)
    at Module.executeUserEntryPoint [as runMain] (node:internal/modules/run_main:154:5)
    at node:internal/main/run_main_module:33:47 {
  generatedMessage: true,
  code: 'ERR_ASSERTION',
  actual: 12,
  expected: 8,
  operator: 'strictEqual',
  diff: 'simple'
}

Node.js v24.15.0

D:\Dev\innovations-lab\ticket-management-system\Exercise\git-practice\bisect-hunt>git bisect start v1.1.0 v1.0.0
Bisecting: 19 revisions left to test after this (roughly 4 steps)
[e48f885913fcc9e97b0ed9a918e5c28d9d3ca6e4] docs: update notes (20)

D:\Dev\innovations-lab\ticket-management-system\Exercise\git-practice\bisect-hunt>git bisect run node test/check.js
running 'node' 'test/check.js'
node:assert:152
  throw new AssertionError(obj);
  ^

AssertionError [ERR_ASSERTION]: Expected values to be strictly equal:

12 !== 8

    at Object.<anonymous> (D:\Dev\innovations-lab\ticket-management-system\Exercise\git-practice\bisect-hunt\test\check.js:5:8)
    at Module._compile (node:internal/modules/cjs/loader:1830:14)
    at Object..js (node:internal/modules/cjs/loader:1961:10)
    at Module.load (node:internal/modules/cjs/loader:1553:32)
    at Module._load (node:internal/modules/cjs/loader:1355:12)
    at wrapModuleLoad (node:internal/modules/cjs/loader:255:19)
    at Module.executeUserEntryPoint [as runMain] (node:internal/modules/run_main:154:5)
    at node:internal/main/run_main_module:33:47 {
  generatedMessage: true,
  code: 'ERR_ASSERTION',
  actual: 12,
  expected: 8,
  operator: 'strictEqual',
  diff: 'simple'
}

Node.js v24.15.0
Bisecting: 9 revisions left to test after this (roughly 3 steps)
[f0af5eedb46c2db4bde704308416071ac682f51c] docs: update notes (10)
running 'node' 'test/check.js'
sla checks passed
Bisecting: 4 revisions left to test after this (roughly 2 steps)
[2121c2a004d29cef2edabe30e8aacbd1a42bbbd9] docs: update notes (15)
running 'node' 'test/check.js'
node:assert:152
  throw new AssertionError(obj);
  ^

AssertionError [ERR_ASSERTION]: Expected values to be strictly equal:

12 !== 8

    at Object.<anonymous> (D:\Dev\innovations-lab\ticket-management-system\Exercise\git-practice\bisect-hunt\test\check.js:5:8)
    at Module._compile (node:internal/modules/cjs/loader:1830:14)
    at Object..js (node:internal/modules/cjs/loader:1961:10)
    at Module.load (node:internal/modules/cjs/loader:1553:32)
    at Module._load (node:internal/modules/cjs/loader:1355:12)
    at wrapModuleLoad (node:internal/modules/cjs/loader:255:19)
    at Module.executeUserEntryPoint [as runMain] (node:internal/modules/run_main:154:5)
    at node:internal/main/run_main_module:33:47 {
  generatedMessage: true,
  code: 'ERR_ASSERTION',
  actual: 12,
  expected: 8,
  operator: 'strictEqual',
  diff: 'simple'
}

Node.js v24.15.0
Bisecting: 2 revisions left to test after this (roughly 1 step)
[98b223c6f5a0edf398b8e15bd2d1626417b7bb4d] docs: update notes (12)
running 'node' 'test/check.js'
sla checks passed
Bisecting: 0 revisions left to test after this (roughly 1 step)
[1368ebaa4d0832dea8831e9b071c21b9a576e5a3] refactor(sla): extract SLA table
running 'node' 'test/check.js'
node:assert:152
  throw new AssertionError(obj);
  ^

AssertionError [ERR_ASSERTION]: Expected values to be strictly equal:

12 !== 8

    at Object.<anonymous> (D:\Dev\innovations-lab\ticket-management-system\Exercise\git-practice\bisect-hunt\test\check.js:5:8)
    at Module._compile (node:internal/modules/cjs/loader:1830:14)
    at Object..js (node:internal/modules/cjs/loader:1961:10)
    at Module.load (node:internal/modules/cjs/loader:1553:32)
    at Module._load (node:internal/modules/cjs/loader:1355:12)
    at wrapModuleLoad (node:internal/modules/cjs/loader:255:19)
    at Module.executeUserEntryPoint [as runMain] (node:internal/modules/run_main:154:5)
    at node:internal/main/run_main_module:33:47 {
  generatedMessage: true,
  code: 'ERR_ASSERTION',
  actual: 12,
  expected: 8,
  operator: 'strictEqual',
  diff: 'simple'
}

Node.js v24.15.0
Bisecting: 0 revisions left to test after this (roughly 0 steps)
[38761f33f66bca4efa756c7f1c0218ca92f72c64] docs: update notes (13)
running 'node' 'test/check.js'
sla checks passed
1368ebaa4d0832dea8831e9b071c21b9a576e5a3 is the first bad commit
commit 1368ebaa4d0832dea8831e9b071c21b9a576e5a3
Author: CaseFlow Team <team@innovationslab.ai>
Date:   Tue Sep 15 14:00:00 2026 +0530

    refactor(sla): extract SLA table

 CHANGELOG.md     | 1 +
 src/sla-table.js | 1 +
 src/sla.js       | 2 +-
 3 files changed, 3 insertions(+), 1 deletion(-)
 create mode 100644 src/sla-table.js
bisect found first bad commit

## 6. First bad commit

- **SHA:** `1368ebaa4d0832dea8831e9b071c21b9a576e5a3`
- **Message:** `refactor(sla): extract SLA table`
- **Author:** CaseFlow Team
- **Affected files:**
  - `src/sla-table.js`
  - `src/sla.js`
  - `CHANGELOG.md`

## 7. Root cause

The regression was introduced during the SLA table extraction.

The test expected an SLA value of `8`, but the extracted implementation returned `12`.

## 8. Why the commit message hid the regression

The commit was labeled refactor(sla): extract SLA table, which gave no indication that it affected SLA calculations or introduced a regression. As a result, the problem wasn’t obvious from the commit message alone.

## 9. how `git log -S` or `git blame` would have found it too

**Using git log -S**

```bash
git log -S"12" --oneline
```

Searches commit history for changes in the number of occurrences of the specified string.

Would have helped identify when a suspicious value or code snippet was introduced or removed.

**Using git blame**

```bash
git blame -w -C
```

Shows the commit, author, and date associated with each line.

Could help trace suspicious code back to the commit that introduced it.
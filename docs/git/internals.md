# Git Internals

## 1. Commit Object

**Commit inspected:** `025d522b9b1ae1db097a308a5ef555135dbd2ddd`

**Commit message:** Merge pull request #4 from vickey131/feature/day10

**Commands:**

```bash
git cat-file -t HEAD
git cat-file -p HEAD
```

**Output:**

```text
commit
```

```text
tree 97c8a7453cbc99d01112fe450bf62011c5cb2abe
parent fde754b098fcb85bb406d72f26f7c3f96542ed01
parent decfe7294f78f36e281b2e57de63a8f22a8d908a
author vickey131 <131186844+vickey131@users.noreply.github.com>
committer GitHub <noreply@github.com>

Merge pull request #4 from vickey131/feature/day10

Feature/day10
```

**Explanation:**

A commit object stores metadata about a commit and references its root tree.

The inspected commit is a merge commit because it contains two parent references.

- Tree: `97c8a7453cbc99d01112fe450bf62011c5cb2abe`
- First parent: `fde754b098fcb85bb406d72f26f7c3f96542ed01`
- Second parent: `decfe7294f78f36e281b2e57de63a8f22a8d908a`

## 2. Tree Object

**Tree SHA:** `97c8a7453cbc99d01112fe450bf62011c5cb2abe`

**Commands:**

```bash
git cat-file -t 97c8a7453cbc99d01112fe450bf62011c5cb2abe
git cat-file -p 97c8a7453cbc99d01112fe450bf62011c5cb2abe
```

**Output:**

```text
tree
```

The tree contains entries such as:

```text
100644 blob a547bf36d8d11a4f89c59c144f24795749086dd1 .gitignore
100644 blob 2d31cb6812c559c0ab8e67de3cfe5fc58ef78eb4 README.md
040000 tree 7ab9b3677ae23f8b3c3f00e4ddb30d758eb757fa docs
100644 blob 73dc034a94a3a57fc2983df1b87a18e9eba8accc package.json
040000 tree 4e9cd036c97a13c3b6e5b97a349dcaafefcb6cf2 src
```

**Explanation:**

A tree object represents a directory in Git. It stores references to files and subdirectories.

- `100644` represents a regular file.
- `040000` represents a directory.
- `blob` identifies file content.
- `tree` identifies a subdirectory.
- SHA identifies the referenced Git object.

The inspected tree contains references to files such as `.gitignore`, `README.md`, and `package.json`, along with subdirectories such as `docs` and `src`.

## 3. Blob Object

**Blob SHA:** `a547bf36d8d11a4f89c59c144f24795749086dd1`

**File:** `.gitignore`

**Commands:**

```bash
git cat-file -t a547bf36d8d11a4f89c59c144f24795749086dd1
git cat-file -p a547bf36d8d11a4f89c59c144f24795749086dd1
```

**Output:**

```text
blob
```

The blob contains the `.gitignore` file contents, including:

```text
# Logs
logs
*.log
npm-debug.log*
yarn-debug.log*
yarn-error.log*
pnpm-debug.log*
lerna-debug.log*

node_modules
dist
dist-ssr
*.local

# Editor directories and files
.vscode/*
!.vscode/extensions.json
.idea
.DS_Store
*.suo
*.ntvs*
*.njsproj
*.sln
*.sw?
```

**Explanation:**

A blob object stores the actual content of a file. It does not store the filename or directory structure. The tree object stores the filename and references the blob.

## 4. Git References

### HEAD

**Commands:**

```bash
type .git\HEAD
git rev-parse HEAD
```

**Output:**

```text
ref: refs/heads/main
```

```text
025d522b9b1ae1db097a308a5ef555135dbd2ddd
```

**Explanation:**

HEAD is a symbolic reference pointing to the local `main` branch. It identifies the current checkout.

### Local main

**Command:**

```bash
git rev-parse refs/heads/main
```

**Output:**

```text
025d522b9b1ae1db097a308a5ef555135dbd2ddd
```

**Explanation:**

`refs/heads/main` points to the latest commit of the local main branch.

### Remote-tracking main

**Command:**

```bash
git rev-parse refs/remotes/origin/main
```

**Output:**

Pending inspection.

**Explanation:**

`refs/remotes/origin/main` represents the latest remote main commit recorded in the local repository. It is updated when Git fetches changes from the remote.

## 5. Summary

- **Commit:** Stores commit metadata, parent references and a reference to the root tree.
- **Tree:** Stores directory structure and references to blobs and other trees.
- **Blob:** Stores the actual contents of a file.
- **HEAD:** Identifies the current checkout.
- **Local main:** References the local main branch's commit.
- **origin/main:** Represents the locally recorded state of the remote main branch.

The relationship between these objects is:

**Commit → Tree → Blob**

## Rebase

### Interactive rebase

Rewrote the eight commits in `feature/case-export` into exactly three conventional commits:

1. `feat(export): add CSV export of cases`
2. `test(export): cover CSV header and rows`
3. `docs(export): document toCsv`

Removed the temporary-file commit pair entirely.

Verified the export tests using:

```bash
node src/export.test.js
```

The test completed successfully.

### Force-with-lease experiment

1. Pushed the rewritten branch using `git push --force-with-lease`. The initial push succeeded.
2. Created a second clone of `remote.git`.
3. Added and pushed a new commit (`c4f15f7`) from the second clone.
4. In the original clone, amended the last documentation commit, creating `e5fb9bc`.
5. Tried pushing again using `git push --force-with-lease`.

**Result:** Git rejected the push with `(stale info)` because the remote branch had advanced, while the original clone's remote-tracking reference remained unchanged.

This demonstrates that `--force-with-lease` prevents accidentally overwriting remote changes that the local repository has not fetched.

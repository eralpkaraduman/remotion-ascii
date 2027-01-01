# Releasing

Releases go to npmjs.org through `.github/workflows/release.yml`, with trusted publishing and staged approval.

1. Stay on 0.x semver. A breaking change is a minor bump; anything else is a patch.
2. `main` takes changes only through pull requests. On a branch from an up to date `main`, run `npm version patch --no-git-tag-version` (or `minor`), commit the change and open a pull request. The maintainer merges it.
3. Update `main`, wait for green CI on the merged commit, then tag it and push only the tag: `git tag -a vX.Y.Z -m vX.Y.Z && git push origin vX.Y.Z`.
4. Watch the Release workflow until it passes. It tests, stages the publish and creates the GitHub release.
5. Tell the maintainer the version is staged. They inspect it with `npm stage download` and approve it with 2FA on npmjs.com.

Never run `npm publish` or `npm stage publish` locally, and never approve a staged version. If the workflow fails after the tag is pushed, report it; do not delete or move the tag.

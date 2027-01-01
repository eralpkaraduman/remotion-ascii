# Releasing

Releases go to npmjs.org through `.github/workflows/release.yml`, with trusted publishing and staged approval.

1. Stay on 0.x semver. A breaking change is a minor bump; anything else is a patch.
2. Start from a clean main that matches origin/main, with CI green on the last commit.
3. Run `npm version patch` or `npm version minor`, then `git push --follow-tags`.
4. Watch the Release workflow until it passes. It tests, stages the publish and creates the GitHub release.
5. Tell the maintainer the version is staged. They inspect it with `npm stage download` and approve it with 2FA on npmjs.com.

Never run `npm publish` or `npm stage publish` locally, and never approve a staged version. If the workflow fails after the tag is pushed, report it; do not delete or move the tag.

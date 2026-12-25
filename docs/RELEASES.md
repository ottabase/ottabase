# Releases

How a new version of Ottabase is made, for the people who maintain this repository. If you build an app on Ottabase, you
do not release anything here: see [Build your app on Ottabase](./BUILDING_ON_OTTABASE.md) for taking a new version in.

## Versions

Ottabase follows [Semantic Versioning](https://semver.org/). [The changelog](../CHANGELOG.md) lists every change a user
can notice. Changes that are merged but not released are under `Unreleased`, at the top.

The packages are not published to npm. A release is a tag in this repository.

## Make a release

1. Merge the reviewed changes into `main`, and wait until CI is green: lint, types, tests and build.
2. In `CHANGELOG.md`, move the entries from `Unreleased` into a section with the new version and the date.
3. Merge that, then tag the commit and push the tag:

```bash
git tag v1.1.0
git push origin v1.1.0
```

4. Publish the release on GitHub, with that section of the changelog as its text.

Say what someone has to do after they take the version in, such as running the migrations. Put it first.

## Fix something urgent

Do the same, and raise the last number. In the release text, say what was wrong, who was affected and since when.

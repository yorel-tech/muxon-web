# Rules for this repository

These rules apply to everyone who changes this repository, people and AI agents alike.

## Tests

Every code change comes with both unit tests and integration tests, wherever possible, in the same pull
request as the change.

- **Unit tests** cover the new or changed logic, including the failure cases.
- **Integration tests** cover the behaviour across real boundaries, such as the API and the database.
- A bug fix includes a test that fails without the fix.
- When one kind of test is not possible, say which one and why in the pull request description.
- Run the tests you add or change before you open the pull request, and never disable a test to get a
  green build.
- Changes that touch only documentation or comments need no tests.

### Where tests go

This repository has no test runner yet. Until it has one, run `npm run lint`, `npm run format:check` and
`npm run build`, check the change in a browser, and say in the pull request what you checked. When a change
adds a test runner, replace this section with where the tests go and how to run them.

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

| Kind        | Location            | Command                                          |
| ----------- | ------------------- | ------------------------------------------------ |
| Unit        | `tests/unit`        | `npm test`                                       |
| Integration | `tests/integration` | `npm run build`, then `npm run test:integration` |

The integration tests run the built console in Chromium. `tests/integration/fake-core.mjs` stands in for
Core and keeps its data in memory. When a page needs an endpoint that it does not have, add it there with
the answers of the OpenAPI description in `muxon-core`. Install the browser once with
`npx playwright install chromium`.

Also run `npm run lint` and `npm run format:check`.

## Manual tests

When a change needs testing by hand, for example on a real hypervisor, a real network or a running console,
add it to [`MANUAL_TESTING.md`](https://github.com/yorel-tech/openspec/blob/main/MANUAL_TESTING.md) in
`yorel-tech/openspec` as part of the same work: what to test, the steps, the expected result and the pull
requests it covers. Pending manual tests do not block merging; they are run together later.

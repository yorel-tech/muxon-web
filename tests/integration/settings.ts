export const WEB_PORT = 4100;
export const API_PORT = 4180;

/** No identity provider runs: the tests start with a stored session. */
export const OIDC = { authority: "http://localhost:4180/oidc", clientId: "muxon-test" };

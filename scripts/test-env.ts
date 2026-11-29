/**
 * Loaded before every test file (`--import` in the test scripts). A server built without injected settings reads
 * process.env, so a developer's own AGENTDOCK_IN_CONTAINER or AGENTDOCK_DEV_ORIGIN would change what the gate
 * accepts in a test. Each test process starts without them.
 */
for (const name of ["AGENTDOCK_IN_CONTAINER", "AGENTDOCK_DEV_ORIGIN"]) {
  delete process.env[name];
}

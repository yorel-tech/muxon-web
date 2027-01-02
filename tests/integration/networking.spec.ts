import { TENANT, expect, rowAction, test, type Core } from "./console";

/** A VPC with one subnet per name. */
async function createVpc(core: Core, ...subnets: { name: string; public: boolean }[]) {
  const vpc = await core.create("/vpcs", { name: "production", cidr: "10.0.0.0/16" });
  const created: { id: string }[] = [];
  for (const [index, subnet] of subnets.entries()) {
    created.push(
      await core.create(`/vpcs/${vpc.id}/subnets`, {
        ...subnet,
        cidr: `10.0.${index}.0/24`,
        gatewayIp: `10.0.${index}.1`,
        datacenterId: "dc-1",
      })
    );
  }
  return { id: vpc.id, subnets: created };
}

/** Public addresses that the tenant may use. */
async function assign(core: Core, firstAddress = "203.0.113.10", lastAddress = "203.0.113.11") {
  const pools = "/api/v1/datacenters/dc-1/public-ip-pools";
  const pool = await core.post(pools, { name: "office", cidr: "203.0.113.0/24" });
  await core.post(`${pools}/${pool.id}/assignments`, {
    tenantId: TENANT,
    firstAddress,
    lastAddress,
  });
}

const addEdgeNode = (core: Core) =>
  core.post("/api/v1/datacenters/dc-1/network-edge-nodes", {
    name: "edge-1",
    host: "10.0.0.20",
    type: "STANDARD",
    capabilities: {},
  });

test("creates a VPC and a subnet, and shows the subnet becoming active", async ({ page, core }) => {
  await page.goto("/tenant/vpcs");
  await expect(page.getByText("No VPCs yet")).toBeVisible();

  await page.getByRole("button", { name: "Create VPC" }).click();
  await page.getByLabel("Name", { exact: true }).fill("production");
  await page.getByLabel("IPv4 range").fill("8.8.0.0/16");
  await page.getByRole("button", { name: "Create VPC" }).last().click();
  await expect(page.getByRole("alert").first()).toBeVisible();
  await page.getByLabel("IPv4 range").fill("10.0.0.0/16");
  await page.getByRole("button", { name: "Create VPC" }).last().click();
  await page.getByRole("link", { name: "production" }).click();

  await page.getByRole("button", { name: "Create subnet" }).click();
  await expect(page.getByLabel("IPv4 range")).toHaveValue("10.0.0.0/24");
  await page.getByLabel("Name", { exact: true }).fill("web");
  await page.getByRole("button", { name: "Create subnet" }).last().click();
  const row = page.getByRole("row", { name: /web/ });
  await expect(row).toContainText("Pending");
  await expect(row).toContainText("Active", { timeout: 10_000 });
  expect(await core.lastBody("POST", "/subnets")).toEqual({
    name: "web",
    cidr: "10.0.0.0/24",
    datacenterId: "dc-1",
    gatewayIp: "10.0.0.1",
    dnsServers: [],
    public: false,
  });
});

test("keeps a dialog open with the API's reason when it refuses", async ({ page, core }) => {
  await createVpc(core, { name: "web", public: false });
  await page.goto("/tenant/vpcs");
  await rowAction(page, "production", "Delete");
  await page.getByRole("button", { name: "Delete VPC" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "VPC still has subnets" })).toBeVisible();
  await page.getByRole("button", { name: "Cancel" }).click();
  await expect(page.getByRole("link", { name: "production" })).toBeVisible();
});

test("limits a subnet to one stack", async ({ page, core }) => {
  const vpc = await createVpc(core, { name: "web", public: false });
  const stack = await core.create("/datacenters/dc-1/stacks", { name: "shop" });
  await page.goto(`/tenant/vpcs/${vpc.id}`);
  await rowAction(page, "web", "Who can use it");
  await page.getByRole("button", { name: "Remove All stacks of the tenant" }).click();
  await expect(page.getByText("No stack can use this subnet.")).toBeVisible();
  await page.getByLabel("Allow").selectOption({ label: "Stack shop" });
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await expect(page.getByRole("listitem").filter({ hasText: "Stack shop" })).toBeVisible();
  expect(await core.lastBody("POST", "/access")).toEqual({
    principalType: "STACK",
    principalId: stack.id,
    permissions: ["ATTACH", "VIEW"],
  });
});

test("adds and deletes a security group rule", async ({ page, core }) => {
  const vpc = await createVpc(core);
  await page.goto(`/tenant/vpcs/${vpc.id}`);
  await page.getByRole("button", { name: "Security groups" }).click();
  await page.getByRole("button", { name: "Create security group" }).click();
  await page.getByLabel("Name", { exact: true }).fill("web-servers");
  await page.getByRole("button", { name: "Create security group" }).last().click();
  await page.getByRole("button", { name: "web-servers", exact: true }).click();

  await page.getByRole("button", { name: "Add rule" }).click();
  await page.getByLabel("Ports").fill("443");
  await page.getByRole("button", { name: "Add rule" }).click();
  await expect(page.getByRole("row", { name: /Incoming.*TCP.*443.*Anywhere/ })).toBeVisible();

  await rowAction(page, "Incoming TCP 443", "Delete");
  await page.getByRole("button", { name: "Delete rule" }).click();
  await expect(page.getByRole("row", { name: /Outgoing/ })).toBeVisible();
  await expect(page.getByRole("row", { name: /Incoming/ })).toHaveCount(0);
});

test("lets the VMs of an isolated VPC reach external networks", async ({ page, core }) => {
  const vpc = await createVpc(core, { name: "web", public: false }, { name: "db", public: false });
  await page.goto(`/tenant/vpcs/${vpc.id}`);
  await expect(page.getByText("VMs reach them only through a gateway")).toBeVisible();
  await expect(page.getByText(/Traffic between the subnets .* not available yet/)).toBeVisible();
  const outbound = page.getByLabel("VMs can reach external networks");
  await page.getByRole("button", { name: "Edit", exact: true }).click();
  await expect(page.getByText("This is not set up in the datacenter")).toBeVisible();
  await expect(outbound).toBeDisabled();
  await page.getByRole("button", { name: "Cancel" }).click();

  await core.post("/api/v1/datacenters/dc-1/network-edge-nodes", {
    name: "edge-1",
    host: "10.0.0.20",
    type: "STANDARD",
    capabilities: { outboundAddress: "203.0.113.5" },
  });
  await page.reload();
  await expect(page.getByText(/Traffic between the subnets/)).toBeHidden();
  await page.getByRole("button", { name: "Edit", exact: true }).click();
  await expect(page.getByText("Nobody outside can reach the VMs")).toBeVisible();
  await outbound.check();
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("this is being set up")).toBeVisible();
  // Without a reload of the page.
  await expect(page.getByText("VMs can reach them", { exact: true })).toBeVisible({
    timeout: 10_000,
  });
  expect(await core.lastBody("PUT", `/vpcs/${vpc.id}`)).toMatchObject({ outboundAccess: true });
});

test("an administrator ends outbound access of a tenant", async ({ page, core }) => {
  await core.create("/vpcs", { name: "open", cidr: "10.1.0.0/16", outboundAccess: true });
  await page.goto(`/system/tenants/${TENANT}`);
  await page.getByRole("button", { name: "Network", exact: true }).click();
  await page.getByRole("button", { name: "Edit limits" }).click();
  await page.getByLabel("VPCs of the tenant may reach external networks").uncheck();
  await expect(page.getByText("VMs that use this now lose their access")).toBeVisible();
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("VMs that use this now lose their access")).toBeHidden();

  await page.goto("/tenant/vpcs");
  await page.getByRole("button", { name: "Create VPC" }).click();
  await expect(page.getByText("Your administrator does not allow this")).toBeVisible();
  await expect(page.getByLabel("VMs can reach external networks")).toBeDisabled();
  await page.getByRole("button", { name: "Cancel" }).click();
  await page.getByRole("link", { name: "open" }).click();
  await expect(page.getByText("VMs reach them only through a gateway")).toBeVisible();
});

test("connects a VPC to the internet once there is an edge node", async ({ page, core }) => {
  const vpc = await createVpc(core, { name: "dmz", public: true });
  await assign(core);
  await core.create("/datacenters/dc-1/floating-ips");
  await page.goto(`/tenant/vpcs/${vpc.id}`);
  await page.getByRole("button", { name: "Gateways" }).click();

  await page.getByRole("button", { name: "Create internet gateway" }).click();
  await page.getByRole("button", { name: "Create internet gateway" }).last().click();
  await expect(page.getByText("No active edge node in this datacenter")).toBeVisible();
  await addEdgeNode(core);
  await page.getByRole("button", { name: "Create internet gateway" }).last().click();
  await expect(page.getByRole("region", { name: "Internet gateway" })).toContainText("Active", {
    timeout: 10_000,
  });

  await page.getByRole("button", { name: "Create NAT gateway" }).click();
  await page.getByLabel("Name", { exact: true }).fill("nat");
  await page.getByLabel("Public subnet").selectOption({ label: "dmz (Frankfurt)" });
  await page.getByLabel("Floating IP").selectOption({ label: "203.0.113.10" });
  await page.getByRole("button", { name: "Create NAT gateway" }).last().click();
  await expect(page.getByRole("region", { name: "NAT gateways" })).toContainText("203.0.113.10");

  await page.getByRole("button", { name: "Routes" }).click();
  await page.getByRole("button", { name: "Add route" }).click();
  await page.getByRole("button", { name: "Add route" }).last().click();
  await expect(page.getByRole("row", { name: /0\.0\.0\.0\/0.*Internet gateway/ })).toBeVisible();
  // The route inside the VPC belongs to the VPC and has no menu.
  await expect(page.getByTitle("Actions for 10.0.0.0/16")).toHaveCount(0);
});

test("balances traffic over a VM", async ({ page, core }) => {
  const vpc = await createVpc(core, { name: "web", public: true });
  await assign(core);
  await core.create("/datacenters/dc-1/floating-ips");
  const vm = await core.create("/vms", {
    name: "web-1",
    spec: { network: { nics: [{ subnetId: vpc.subnets[0].id, ip_address: "10.0.0.20" }] } },
  });
  await core.create("/vms", { name: "elsewhere", spec: { network: { nics: [] } } });
  await page.goto(`/tenant/vpcs/${vpc.id}`);
  await page.getByRole("button", { name: "Load balancers" }).click();
  await page.getByRole("button", { name: "Create load balancer" }).click();
  await page.getByLabel("Name", { exact: true }).fill("front");
  await page.getByLabel("Subnet", { exact: true }).selectOption({ label: "web (Frankfurt)" });
  await page.getByLabel("Floating IP").selectOption({ label: "203.0.113.10" });
  await page.getByRole("button", { name: "Create load balancer" }).last().click();
  await page.getByRole("button", { name: "front", exact: true }).click();

  await page.getByRole("button", { name: "Add listener" }).click();
  await page.getByLabel("Port", { exact: true }).fill("443");
  await page.getByRole("button", { name: "Add listener" }).click();
  await expect(page.getByRole("region", { name: "Listeners" })).toContainText("443");
  expect(await core.lastBody("POST", "/listeners")).toEqual({
    protocol: "TCP",
    port: 443,
    targetPort: 443,
  });

  await page.getByRole("button", { name: "Add target" }).click();
  await expect(page.getByLabel("VM", { exact: true }).locator("option")).not.toContainText([
    "elsewhere",
  ]);
  await page.getByLabel("VM", { exact: true }).selectOption({ label: "web-1" });
  await page.getByLabel("Port", { exact: true }).fill("443");
  await page.getByRole("button", { name: "Add target" }).click();
  await expect(page.getByRole("region", { name: "Targets" })).toContainText("web-1");
  expect(await core.lastBody("POST", "/targets")).toEqual({ vmId: vm.id, port: 443, weight: 1 });
});

test("allocates, attaches, detaches and releases a floating IP", async ({ page, core }) => {
  const vpc = await createVpc(core, { name: "web", public: false });
  const vm = await core.create("/vms", {
    name: "web-1",
    spec: { network: { nics: [{ subnetId: vpc.subnets[0].id, ip_address: "10.0.0.20" }] } },
  });
  await assign(core);
  await page.goto("/tenant/floating-ips");
  await page.getByRole("button", { name: "Allocate floating IP" }).click();
  await expect(page.getByText("You use 0 of your 2 public addresses here.")).toBeVisible();
  await page.getByRole("button", { name: "Allocate", exact: true }).click();

  await rowAction(page, "203.0.113.10", "Attach to VM");
  await page.getByLabel("VM", { exact: true }).selectOption({ label: "web-1" });
  await expect(page.getByLabel("Private IP address")).toHaveValue("10.0.0.20");
  await page.getByRole("button", { name: "Attach", exact: true }).click();
  await expect(page.getByRole("row", { name: /203\.0\.113\.10/ })).toContainText("Associated");
  expect(await core.lastBody("POST", "/associate")).toEqual({
    vmId: vm.id,
    privateIp: "10.0.0.20",
  });

  await rowAction(page, "203.0.113.10", "Detach from VM");
  await page.getByRole("button", { name: "Detach", exact: true }).click();
  await rowAction(page, "203.0.113.10", "Release");
  await page.getByRole("button", { name: "Release", exact: true }).click();
  await expect(page.getByText("No floating IPs yet")).toBeVisible();
});

test("shows no controls to someone who may only look", async ({ page, core }) => {
  const vpc = await createVpc(core, { name: "web", public: false });
  await core.reset({ readOnly: true });
  await core.create("/vpcs", { name: "production", cidr: "10.0.0.0/16" });
  await page.goto("/tenant/vpcs");
  await expect(page.getByRole("link", { name: "production" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Create VPC" })).toHaveCount(0);
  await expect(page.getByTitle("Actions for production")).toHaveCount(0);

  await page.goto(`/tenant/vpcs/${vpc.id}`);
  await expect(page.getByText("This VPC was not found in the open tenant.")).toBeVisible();
});

test("offers a tenant only its own public addresses", async ({ page, core }) => {
  await page.goto("/tenant/floating-ips");
  await page.getByRole("button", { name: "Allocate floating IP" }).click();
  await expect(page.getByText(/No public address is assigned to you/)).toBeVisible();
  await page.getByRole("button", { name: "Cancel" }).click();

  await assign(core);
  for (const address of ["203.0.113.11", "Any free address"]) {
    await page.getByRole("button", { name: "Allocate floating IP" }).click();
    await page.getByLabel("Address", { exact: true }).selectOption({ label: address });
    await page.getByRole("button", { name: "Allocate", exact: true }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
  }
  await expect(page.getByRole("row", { name: /203\.0\.113\.11/ })).toBeVisible();
  await expect(page.getByRole("row", { name: /203\.0\.113\.10/ })).toBeVisible();
  await page.getByRole("button", { name: "Allocate floating IP" }).click();
  await expect(page.getByText(/You use all your public addresses/)).toBeVisible();
});

test("an administrator limits a pool and gives addresses to a tenant", async ({ page, core }) => {
  await core.post("/api/v1/tenants", { id: TENANT, name: "demos" });
  await page.goto("/system/networking");
  await page.getByRole("button", { name: "Public IP pools" }).click();
  await page.getByRole("button", { name: "Add pool" }).click();
  await page.getByLabel("Name", { exact: true }).fill("office");
  await page.getByLabel("IPv4 range").fill("192.168.1.0/24");
  await page.getByLabel("Last address (optional)").fill("192.168.2.1");
  await page.getByRole("button", { name: "Add pool" }).last().click();
  await expect(page.getByText("192.168.2.1 is not an address in 192.168.1.0/24.")).toBeVisible();
  await page.getByLabel("Last address (optional)").fill("192.168.1.253");
  await page.getByRole("button", { name: "Add pool" }).last().click();
  await expect(page.getByRole("row", { name: /192\.168\.1\.1 to .*\.253/ })).toContainText(
    "0 of 253"
  );

  await rowAction(page, "office", "Assign to a tenant");
  await page.getByLabel("First address").fill("192.168.1.10");
  await page.getByLabel("Last address (optional)").fill("192.168.1.19");
  await page.getByRole("button", { name: "Assign", exact: true }).click();
  await expect(page.getByRole("row", { name: /demos/ })).toContainText(
    "192.168.1.10 to 192.168.1.19"
  );
  expect(await core.lastBody("POST", "/assignments")).toEqual({
    tenantId: TENANT,
    firstAddress: "192.168.1.10",
    lastAddress: "192.168.1.19",
  });

  await rowAction(page, "office", "Edit");
  await page.getByLabel("Last address (optional)").fill("");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByRole("row", { name: /office.*0 of 254/ })).toBeVisible();
});

test("the page of a tenant has its network limits and addresses", async ({ page, core }) => {
  await createVpc(core, { name: "web", public: false }, { name: "db", public: false });
  await assign(core, "203.0.113.10", "203.0.113.19");
  await core.create("/datacenters/dc-1/floating-ips");
  await page.goto(`/system/tenants/${TENANT}`);
  await page.getByRole("button", { name: "Network", exact: true }).click();
  const row = page.getByRole("row", { name: /203\.0\.113\.10 to/ });
  await expect(row).toContainText("9 of 10");
  await expect(row).toContainText("203.0.113.10 (not used)");
  await rowAction(page, "203.0.113.10 to 203.0.113.19", "Take back");
  await page.getByRole("button", { name: "Take back" }).last().click();
  await expect(page.getByText(/203\.0\.113\.10 is a floating IP of the tenant/)).toBeVisible();
  await page.getByRole("button", { name: "Cancel" }).click();

  await page.getByRole("button", { name: "Edit limits" }).click();
  await page.getByLabel("Subnets per VPC").fill("1");
  await expect(page.getByText(/2\. Nothing is removed, but new ones are refused/)).toBeVisible();
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("2 of 1", { exact: true })).toBeVisible();
  expect(await core.lastBody("PUT", "/network-policy")).toEqual({
    maxVpcs: 10,
    maxSubnetsPerVpc: 1,
    vpnAllowed: false,
    outboundAllowed: true,
  });
});

test("creates a VXLAN zone, shows why it failed, and tries again", async ({ page, core }) => {
  await page.goto("/system/networking");
  await page.getByRole("button", { name: "Add provider network" }).click();
  await page.getByLabel("Name", { exact: true }).fill("overlay");
  await page.getByLabel("Bridge on the hypervisor").fill("vmbr9");
  await page.getByRole("button", { name: "Add provider network" }).last().click();
  const row = page.getByRole("row", { name: /overlay/ });
  await expect(row).toContainText("Creating");
  expect(await core.lastBody("POST", "/fabric-networks")).toMatchObject({
    type: "VXLAN",
    config: { zoneType: "vxlan", underlayBridge: "vmbr9", manageZone: true },
  });

  await expect(row).toContainText("node 'pve2' has no IPv4 address on bridge 'vmbr9'");
  await row.getByRole("button").last().click();
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(row).toContainText("Active");

  await row.getByRole("button").last().click();
  await page.getByRole("button", { name: "Remove", exact: true }).click();
  await expect(page.getByText("Muxon deletes its zone and its firewall rule")).toBeVisible();
  await page.getByRole("button", { name: "Remove", exact: true }).last().click();
  await expect(row).toContainText("Removing");
  await expect(row).toHaveCount(0);
});

test("sets up a datacenter for tenant networks", async ({ page, core }) => {
  await page.goto("/system/networking");
  await page.getByRole("button", { name: "Add provider network" }).click();
  await page.getByLabel("Name", { exact: true }).fill("tenants");
  await page.getByLabel("How subnets are made").selectOption("BRIDGE_VLAN");
  await page.getByLabel("Bridge on the hypervisor").fill("vmbr0");
  await page.getByRole("button", { name: "Add provider network" }).last().click();
  await expect(page.getByRole("row", { name: /tenants.*Tenant subnets/ })).toBeVisible();
  expect(await core.lastBody("POST", "/fabric-networks")).toMatchObject({
    role: "TENANT_OVERLAY",
    config: { bridge: "vmbr0", vlanPool: { start: 100, end: 199 } },
  });

  await page.getByRole("button", { name: "Public IP pools" }).click();
  await page.getByRole("button", { name: "Add pool" }).click();
  await page.getByLabel("Name", { exact: true }).fill("public");
  await page.getByLabel("IPv4 range").fill("203.0.113.0/24");
  await page.getByRole("button", { name: "Add pool" }).last().click();
  await expect(page.getByRole("row", { name: /public.*0 of 254/ })).toBeVisible();

  await page.getByRole("button", { name: "Edge nodes" }).click();
  await page.getByRole("button", { name: "Register an existing VM" }).click();
  for (const [label, value] of Object.entries({
    Name: "edge-1",
    Host: "10.0.0.20",
    "Agent address": "10.0.0.20:7443",
    "Agent identity": "edge-1.example.net",
    "Hypervisor node": "pve1",
    "VM ID on the hypervisor": "900",
    "Public bridge": "vmbr1",
  })) {
    await page.getByLabel(label, { exact: true }).fill(value);
  }
  const network = page.getByLabel("Network of the public bridge (optional)");
  await network.fill("192.168.0.0");
  await page.getByRole("button", { name: "Register", exact: true }).click();
  await expect(page.getByText("must be an IPv4 range")).toBeVisible();
  await network.fill("192.168.0.0/24");
  await page.getByRole("button", { name: "Register", exact: true }).click();
  await expect(page.getByRole("row", { name: /edge-1.*Active/ })).toBeVisible();
  expect(await core.lastBody("POST", "/network-edge-nodes")).toMatchObject({
    capabilities: { upstreamOnLinkCidr: "192.168.0.0/24" },
  });

  await rowAction(page, "edge-1", "Edit");
  await expect(network).toHaveValue("192.168.0.0/24");
  await network.fill("");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(network).toBeHidden();
  const changed = await core.lastBody("PUT", "");
  expect(changed).toMatchObject({ name: "edge-1" });
  expect(JSON.stringify(changed)).not.toContain("upstreamOnLinkCidr");
  await rowAction(page, "edge-1", "Deactivate");
  await page.getByRole("button", { name: "Deactivate", exact: true }).click();
  await expect(page.getByRole("row", { name: /edge-1.*Deactivated/ })).toBeVisible();
  await rowAction(page, "edge-1", "Activate");
  await expect(page.getByRole("row", { name: /edge-1.*Active/ })).toBeVisible();
  await rowAction(page, "edge-1", "Delete");
  await expect(page.getByText("The VM stays on the hypervisor")).toBeVisible();
  await page.getByRole("button", { name: "Delete", exact: true }).click();
  await expect(page.getByText("No edge nodes yet")).toBeVisible();
});

test("creates, updates, moves and deletes an edge node", async ({ page, core }) => {
  await page.goto("/system/networking");
  await page.getByRole("button", { name: "Edge nodes" }).click();
  await page.getByRole("button", { name: "Create edge node" }).click();
  const submit = page.getByRole("button", { name: "Create edge node" }).last();
  const choose = (label: string, value: string) =>
    page.getByLabel(label, { exact: true }).selectOption(value);
  await choose("Node", "pve3");
  await expect(page.getByText("The node is off")).toBeVisible();
  await expect(submit).toBeDisabled();
  await choose("Node", "pve1");
  // The only storage of this node is chosen already.
  await expect(page.getByLabel("Storage", { exact: true })).toHaveValue("local-lvm");
  await choose("Management bridge", "vmbr0");
  await choose("Public bridge", "vmbr0");
  await page.getByLabel("Address of the edge VM").fill("192.168.1.5");
  await page.getByLabel("Gateway", { exact: true }).fill("192.168.1.1");
  await submit.click();
  await expect(page.getByText("needs its prefix")).toBeVisible();
  await page.getByLabel("Address of the edge VM").fill("192.168.1.5/24");
  await submit.click();

  // Without a reload of the page.
  const row = page.getByRole("row", { name: /edge-1/ });
  await expect(row).toContainText("Creating");
  await expect(row).toContainText("Active", { timeout: 10_000 });
  await expect(row).toContainText("pve1 / 900");
  await expect(row).toContainText("0 of 30");
  await expect(row).toContainText("Update available");
  expect(await core.lastBody("POST", "/managed-edge-nodes")).toEqual({
    name: "edge-1",
    node: "pve1",
    storage: "local-lvm",
    managementBridge: "vmbr0",
    managementAddress: "192.168.1.5/24",
    managementGateway: "192.168.1.1",
    publicBridge: "vmbr0",
    dnsServers: [],
    cpus: 1,
    memoryMb: 512,
    advertisementMode: "ON_LINK",
  });

  await rowAction(page, "edge-1", "Edit");
  await expect(page.getByLabel("Agent address")).toBeHidden();
  await page.getByRole("button", { name: "Cancel" }).click();

  await rowAction(page, "edge-1", "Update");
  await expect(page.getByText("open connections break")).toBeVisible();
  await page.getByRole("button", { name: "Update", exact: true }).click();
  await expect(row).toContainText("Updating");
  await expect(row).toContainText("3.25.1-2", { timeout: 10_000 });
  await expect(row).not.toContainText("Update available");

  await rowAction(page, "edge-1", "Recreate");
  await choose("Node", "pve2");
  await choose("Storage", "nas");
  await page.getByRole("button", { name: "Recreate", exact: true }).click();
  await expect(row).toContainText("pve2 / 902", { timeout: 10_000 });
  expect(await core.lastBody("POST", "/rebuild")).toEqual({ node: "pve2", storage: "nas" });

  await rowAction(page, "edge-1", "Delete");
  await page.getByRole("button", { name: "Delete", exact: true }).click();
  await expect(page.getByText("No edge nodes yet")).toBeVisible({ timeout: 10_000 });
});

test("gives a new VM a free address, or the one that the user chose", async ({ page, core }) => {
  const vpc = await createVpc(core, { name: "web", public: false });
  // Pending subnets are not offered to VMs, and the first look shows it as pending.
  await page.goto(`/tenant/vpcs/${vpc.id}`);
  await expect(page.getByRole("row", { name: /web/ })).toBeVisible();
  const create = async (name: string, fill?: () => Promise<void>) => {
    await page.goto("/tenant/vms");
    await page.getByRole("button", { name: "Create VM" }).click();
    await page.getByPlaceholder("my-vm").fill(name);
    for (let step = 0; step < 4; step++) await page.getByRole("button", { name: "Next" }).click();
    await page
      .getByLabel("Network", { exact: true })
      .selectOption({ label: "production / web (10.0.0.0/24)" });
    await expect(page.getByLabel("IP allocation").locator("option")).toHaveText([
      "Automatic",
      "Static",
    ]);
    await fill?.();
    for (let step = 0; step < 2; step++) await page.getByRole("button", { name: "Next" }).click();
    await page.getByRole("button", { name: "Create VM" }).last().click();
  };
  const sentCard = async () => {
    const { spec } = (await core.lastBody("POST", "/vms")) as {
      spec: { network: { nics: object[] } };
    };
    return spec.network.nics[0];
  };
  const card = { isPrimary: true, subnetId: vpc.subnets[0].id, securityGroupIds: [] };

  await create("auto-1");
  await expect(page.getByRole("row", { name: /auto-1/ })).toBeVisible();
  expect(await sentCard()).toEqual({ ...card, ip_allocation: "pool" });

  const choose = async () => {
    await page.getByLabel("IP allocation").selectOption("static");
    await page.getByLabel("IP address", { exact: true }).fill("10.0.0.2");
  };
  await create("fixed-1", choose);
  await expect(page.getByText("10.0.0.2 is already used in the subnet web")).toBeVisible();
  expect(await sentCard()).toEqual({ ...card, ip_allocation: "static", ip_address: "10.0.0.2" });
});

test("says when the system of a VM does not have its address", async ({ page, core }) => {
  const vpc = await createVpc(core, { name: "web", public: false });
  const spec = { network: { nics: [{ subnetId: vpc.subnets[0].id, ip_address: "10.0.0.20" }] } };
  const wrong = await core.create("/vms", {
    name: "web-1",
    spec,
    ip_addresses: ["10.0.0.99"],
    missing_ip_addresses: ["10.0.0.20"],
  });
  const right = await core.create("/vms", { name: "web-2", ip_addresses: ["10.0.0.21"] });

  await page.goto(`/tenant/vms/${wrong.id}`);
  await expect(
    page.getByText(/reports 10\.0\.0\.99, but .* should have 10\.0\.0\.20/)
  ).toBeVisible();
  await page.goto(`/tenant/vms/${right.id}`);
  await expect(page.getByText("10.0.0.21")).toBeVisible();
  await expect(page.getByText(/should have/)).toHaveCount(0);
});

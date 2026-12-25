// A stand-in for Core that keeps networks, stacks and VMs in memory. It answers with the shapes and
// refusals of the real API that the console depends on, and nothing more.
// POST /test/reset empties it, and GET /test/requests lists the changes that were asked for.
import { randomUUID } from "node:crypto";
import { createServer } from "node:http";

const ALLOWED = {
  network: ["view", "create", "update", "delete", "editContents", "manageSubnetAccess"],
  stack: ["view", "create", "update", "delete"],
  vm: ["view", "create", "start", "stop", "delete", "attachIso"],
};

/** What Enterprise adds for showback. */
const SHOWBACK_ALLOWED = {
  showback: ["view", "viewAll", "viewPrices", "managePrices"],
  blueprint: ["view", "deploy"],
};

let db;
let requests;
let readOnly;
/** Set in the Enterprise edition only. */
let license;
let leaseRules;

function reset(options = {}) {
  const datacenter = { id: "dc-1", name: "Frankfurt" };
  db = {
    datacenters: [datacenter],
    grants: [{ id: "grant-1", datacenterId: "dc-1", datacenter, access: true }],
    vpcs: [],
    subnets: [],
    access: [],
    routeTables: [],
    routes: [],
    groups: [],
    rules: [],
    internetGateways: [],
    natGateways: [],
    balancers: [],
    listeners: [],
    targets: [],
    floatingIps: [],
    stacks: [],
    vms: [],
    unmanagedVms: [],
    jobs: [],
    fabricNetworks: [],
    pools: [],
    edgeNodes: [],
    tenants: [],
    users: [],
    blueprints: [],
    priceLists: [],
    accounts: [],
    directory: { configured: false },
    mappings: [],
  };
  leaseRules = {};
  requests = [];
  readOnly = options.readOnly ?? false;
  license = options.license;
}
reset();

class Refusal extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

const add = (list, values) => {
  const item = { id: randomUUID(), createdAt: new Date().toISOString(), ...values };
  list.push(item);
  return item;
};
const find = (list, id) => {
  const item = list.find((candidate) => candidate.id === id);
  if (!item) throw new Refusal(404, "Not found");
  return item;
};
const remove = (list, id) => {
  list.splice(list.indexOf(find(list, id)), 1);
};
const paged = (items) => (_, __, query) => {
  const [page, perPage] = [Number(query.get("page") ?? 1), Number(query.get("perPage") ?? 20)];
  const all = typeof items === "function" ? items(_) : items;
  return {
    total: all.length,
    page,
    perPage,
    items: all.slice((page - 1) * perPage).slice(0, perPage),
  };
};
/** Reaches ACTIVE by the second time it is read, as when the hypervisor needs a moment. */
const settle = (items) =>
  items.map((item) => {
    const seen = { ...item };
    if (item.status === "PENDING") item.status = "ACTIVE";
    return seen;
  });
const takeIp = (id) => {
  if (!id) return;
  const ip = find(db.floatingIps, id);
  const inUse = [...db.natGateways, ...db.balancers].some((item) => item.floatingIpId === id);
  if (ip.status !== "AVAILABLE" || inUse) throw new Refusal(409, "Floating IP is already in use");
};

/** A device change is a job that is done at once. */
const deviceJob = (vmId, jobType) => {
  const job = add(db.jobs, { jobType, entityType: "VM", entityId: vmId, status: "COMPLETED" });
  return { operation_id: job.id, status: "PENDING" };
};
const addDevice = (vmId, part, list, values) => {
  const jobType = list === "disks" ? "VM_ADD_DISK" : "VM_ADD_NIC";
  const devices = find(db.vms, vmId).spec[part][list];
  const slot = Math.max(-1, ...devices.map((device) => device.slot)) + 1;
  devices.push({ ...values, slot });
  return deviceJob(vmId, jobType);
};
const removeDevice = (vmId, part, list, slot) => {
  const spec = find(db.vms, vmId).spec[part];
  spec[list] = spec[list].filter((device) => device.slot !== Number(slot));
  return deviceJob(vmId, list === "disks" ? "VM_REMOVE_DISK" : "VM_REMOVE_NIC");
};

/** A power action keeps the VM busy until its job is read, and then leaves it in the new status. */
const powerJob = (vmId, jobType, nextStatus) => {
  const vm = find(db.vms, vmId);
  const job = add(db.jobs, { jobType, entityType: "VM", entityId: vmId, status: "RUNNING" });
  Object.assign(job, { entityName: vm.name, nextStatus });
  vm.current_task = { ...job, progressPercentage: 0 };
  return { operation_id: job.id, status: "PENDING" };
};
const requireStatus = (vmId, status, message) => {
  if (find(db.vms, vmId).status !== status) throw new Refusal(409, message);
};
const requireNotExpired = (vmId) => {
  if (vmWithLease(find(db.vms, vmId)).lease?.expired) {
    throw new Refusal(409, "The VM has expired. Renew it before you run it.");
  }
};
const readJob = (id) => {
  const job = find(db.jobs, id);
  if (job.nextStatus && job.status === "RUNNING") {
    job.status = "COMPLETED";
    Object.assign(find(db.vms, job.entityId), { status: job.nextStatus, current_task: null });
  }
  return job;
};

/** Every VM costs 24 for its size, and 0.02 for each GB of disk. */
const estimate = (vms) => {
  if (db.priceLists.length === 0) return { priced: false, monthlyTotal: 0, vms: [] };
  const costs = vms.map((vm) => {
    const storage = vm.disks.reduce((sum, disk) => sum + (disk.sizeMb / 1024) * 0.02, 0);
    return { compute: 24, storage, total: 24 + storage };
  });
  return {
    priced: true,
    currency: db.priceLists[0].currency,
    monthlyTotal: costs.reduce((sum, cost) => sum + cost.total, 0),
    vms: costs,
  };
};
/** Every VM cost 30 in every month. The tenants have what was put into them. */
const costReport = (month, tenantId) => {
  const cost = (vms) => ({ compute: vms * 20, storage: vms * 10, floatingIps: 0, total: vms * 30 });
  const vms = db.vms.filter((vm) => !tenantId || vm.tenantId === tenantId);
  const names = Object.fromEntries(db.tenants.map((tenant) => [tenant.id, tenant.name]));
  return {
    month,
    complete: false,
    usageUntil: new Date().toISOString(),
    recordedSince: "2020-01-01T00:00:00Z",
    currency: db.priceLists[0]?.currency ?? null,
    fullyPriced: db.priceLists.length > 0,
    total: cost(vms.length),
    tenants: [...new Set(vms.map((vm) => vm.tenantId))].map((id) => {
      const count = vms.filter((vm) => vm.tenantId === id).length;
      return { tenantId: id, name: names[id] ?? id, vms: count, cost: cost(count) };
    }),
    stacks: [],
    vms: vms.map((vm) => ({
      vmId: vm.id,
      name: vm.name,
      tenantId: vm.tenantId,
      tenantName: names[vm.tenantId] ?? vm.tenantId,
      cpus: 2,
      memoryMb: 4096,
      storageMb: 20480,
      hours: 100,
      runningHours: 100,
      deleted: false,
      cost: cost(1),
    })),
    floatingIps: [],
  };
};
const csvOf = (report) =>
  ["VM,Total", ...report.vms.map((vm) => `${vm.name},${vm.cost.total}`)].join("\n");
/** Expiry dates: a VM follows its stack if that has one. */
const leaseOf = (item, source) =>
  item?.expiresAt && {
    expiresAt: item.expiresAt,
    expired: Date.parse(item.expiresAt) <= Date.now(),
    source,
    renewals: item.renewals ?? 0,
    deletesAt: null,
  };
const withLease = (item) => ({ ...item, lease: leaseOf(item, "STACK") || null });
const vmWithLease = (vm) => {
  const stack = db.stacks.find((candidate) => candidate.id === vm.stackId);
  return { ...vm, lease: leaseOf(stack, "STACK") || leaseOf(vm, "VM") || null };
};
const newExpiry = (requested) => {
  const days = leaseRules.defaultDays ?? leaseRules.maxDays;
  if (requested || !days) return requested;
  return new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString();
};
const setLease = (item, source, expiresAt) => {
  const isRenewal = item.expiresAt && Date.parse(expiresAt) > Date.parse(item.expiresAt);
  if (isRenewal && (item.renewals ?? 0) >= (leaseRules.maxRenewals ?? Infinity)) {
    throw new Refusal(422, "The expiry date was moved as often as this tenant allows");
  }
  Object.assign(item, { expiresAt, renewals: (item.renewals ?? 0) + (isRenewal ? 1 : 0) });
  return leaseOf(item, source);
};
const clearLease = (item) => {
  delete item.expiresAt;
};

const T = "/api/v1/tenants/:tenant";
const V = `${T}/vpcs/:vpc`;
const D = `${T}/datacenters/:dc`;
const S = "/api/v1/datacenters/:dc";
const inVpc = (list) => (p) => list().filter((item) => item.vpcId === p.vpc);

const routes = {
  "GET /api/v1/info": () => ({
    edition: license ? "enterprise" : "core",
    capabilities: license ? ["cost.showback", "governance.leases"] : [],
  }),
  "GET /api/v1/enterprise/license": () => {
    if (!license) throw new Refusal(404, "Not found");
    return license;
  },
  "PUT /api/v1/enterprise/license": (p, body) => {
    // The stand-in cannot check a signature. It takes the text as the new state of the license.
    if (!body.license.startsWith("{")) {
      throw new Refusal(400, "This is not a Muxon license file");
    }
    license = { ...license, ...JSON.parse(body.license) };
    return license;
  },
  "GET /api/v1/me/capabilities": () =>
    Object.fromEntries(
      Object.entries(license ? { ...ALLOWED, ...SHOWBACK_ALLOWED } : ALLOWED).map(
        ([bucket, flags]) => [
          bucket,
          Object.fromEntries(flags.map((flag) => [flag, !readOnly || flag === "view"])),
        ]
      )
    ),
  "GET /api/v1/tenants": (p, b, q) => paged(db.tenants)(p, b, q),
  "POST /api/v1/tenants": (p, body) => add(db.tenants, body),
  // As Core: a user with more than one tenant has to name the one that is open.
  "GET /api/v1/tenants/current": (p, b, query) => {
    const slug = query.get("slug")?.toLowerCase();
    if (!slug && db.tenants.length > 1) {
      throw new Refusal(404, "Multiple tenants: provide slug query param");
    }
    const tenant = db.tenants.find((item) => !slug || item.name.toLowerCase() === slug);
    if (!tenant) throw new Refusal(404, "Tenant not found or access denied");
    return tenant;
  },
  [`GET ${T}/users`]: (p) => ({ items: db.users.filter((user) => user.tenantId === p.tenant) }),
  [`POST ${T}/users`]: (p, body) => add(db.users, { ...body, tenantId: p.tenant }),
  "GET /api/v1/price-lists": () => db.priceLists,
  "POST /api/v1/price-lists": (p, body) => {
    if (body.effectiveFrom < "2020-01-01") {
      throw new Refusal(422, "A new price list cannot start in the past");
    }
    return add(db.priceLists, { ...body, status: "CURRENT", editable: true });
  },
  "GET /api/v1/showback/reports/:month": (p, b, query) =>
    costReport(p.month, query.get("tenantId")),
  "GET /api/v1/showback/reports/:month/csv": (p, b, query) =>
    csvOf(costReport(p.month, query.get("tenantId"))),
  [`GET ${T}/showback/reports/:month`]: (p) => costReport(p.month, p.tenant),
  [`GET ${T}/showback/reports/:month/csv`]: (p) => csvOf(costReport(p.month, p.tenant)),
  [`POST ${T}/cost-estimates`]: (p, body) => estimate(body.vms),
  [`GET ${T}/blueprints`]: () => db.blueprints,
  [`POST ${T}/blueprints`]: (p, body) => add(db.blueprints, body),
  [`POST ${T}/blueprints/:id/cost-estimates`]: (p, body) =>
    estimate(Array(body.inputs.servers).fill({ disks: [{ sizeMb: 51200 }] })),

  "GET /api/v1/datacenters": (p, b, q) => paged(db.datacenters)(p, b, q),
  [`GET ${T}/datacenters`]: (p, b, q) => paged(db.grants)(p, b, q),
  [`POST ${T}/datacenters`]: (p, body) => add(db.grants, body),

  [`GET ${T}/vpcs`]: (p, b, q) => paged(db.vpcs)(p, b, q),
  [`POST ${T}/vpcs`]: (p, body) => {
    if (db.vpcs.some((vpc) => vpc.name === body.name)) {
      throw new Refusal(409, `VPC with name '${body.name}' already exists`);
    }
    const vpc = add(db.vpcs, { ...body, status: "ACTIVE" });
    const table = add(db.routeTables, { vpcId: vpc.id, name: "main", isMain: true });
    add(db.routes, { routeTableId: table.id, destinationCidr: vpc.cidr, targetType: "LOCAL" });
    return vpc;
  },
  [`GET ${V}`]: (p) => find(db.vpcs, p.vpc),
  [`PUT ${V}`]: (p, body) => Object.assign(find(db.vpcs, p.vpc), body),
  [`DELETE ${V}`]: (p) => {
    if (db.subnets.some((subnet) => subnet.vpcId === p.vpc)) {
      throw new Refusal(409, "VPC still has subnets");
    }
    remove(db.vpcs, p.vpc);
  },

  [`GET ${V}/subnets`]: (p, b, q) => paged(settle(inVpc(() => db.subnets)(p)))(p, b, q),
  [`POST ${V}/subnets`]: (p, body) => {
    const subnet = add(db.subnets, { ...body, vpcId: p.vpc, status: "PENDING" });
    add(db.access, {
      subnetId: subnet.id,
      principalType: "ROLE",
      principalId: p.tenant,
      permissions: ["ATTACH", "VIEW"],
    });
    return subnet;
  },
  [`DELETE ${V}/subnets/:id`]: (p) => remove(db.subnets, p.id),
  [`GET ${V}/subnets/:id/access`]: (p) => db.access.filter((entry) => entry.subnetId === p.id),
  [`POST ${V}/subnets/:id/access`]: (p, body) => add(db.access, { ...body, subnetId: p.id }),
  [`DELETE ${V}/subnets/:subnet/access/:id`]: (p) => remove(db.access, p.id),

  [`GET ${V}/route-tables`]: inVpc(() => db.routeTables),
  [`GET ${V}/route-tables/:id/entries`]: (p) =>
    db.routes.filter((route) => route.routeTableId === p.id),
  [`POST ${V}/route-tables/:id/entries`]: (p, body) =>
    add(db.routes, { ...body, routeTableId: p.id }),
  [`DELETE ${V}/route-tables/:table/entries/:id`]: (p) => remove(db.routes, p.id),

  [`GET ${V}/security-groups`]: inVpc(() => db.groups),
  [`POST ${V}/security-groups`]: (p, body) => {
    const group = add(db.groups, { ...body, vpcId: p.vpc });
    add(db.rules, {
      securityGroupId: group.id,
      direction: "EGRESS",
      protocol: "ALL",
      cidr: "0.0.0.0/0",
    });
    return group;
  },
  [`DELETE ${V}/security-groups/:id`]: (p) => remove(db.groups, p.id),
  [`GET ${V}/security-groups/:id/rules`]: (p) =>
    db.rules.filter((rule) => rule.securityGroupId === p.id),
  [`POST ${V}/security-groups/:id/rules`]: (p, body) => {
    if (body.cidr && body.sourceSecurityGroupId) {
      throw new Refusal(400, "Give a cidr or a source security group, not both");
    }
    return add(db.rules, { ...body, securityGroupId: p.id });
  },
  [`DELETE ${V}/security-groups/:group/rules/:id`]: (p) => remove(db.rules, p.id),

  [`GET ${V}/internet-gateway`]: (p) => {
    const [gateway] = settle(inVpc(() => db.internetGateways)(p));
    if (!gateway) throw new Refusal(404, "No internet gateway");
    return gateway;
  },
  [`POST ${V}/internet-gateway`]: (p, body) => {
    if (!db.edgeNodes.some((node) => node.status === "ACTIVE")) {
      throw new Refusal(409, "No active edge node in this datacenter");
    }
    return add(db.internetGateways, { ...body, vpcId: p.vpc, status: "PENDING" });
  },
  [`DELETE ${V}/internet-gateway`]: (p) =>
    remove(db.internetGateways, inVpc(() => db.internetGateways)(p)[0]?.id),
  [`GET ${V}/nat-gateways`]: (p) => settle(inVpc(() => db.natGateways)(p)),
  [`POST ${V}/nat-gateways`]: (p, body) => {
    takeIp(body.floatingIpId);
    return add(db.natGateways, { ...body, vpcId: p.vpc, status: "PENDING" });
  },
  [`DELETE ${V}/nat-gateways/:id`]: (p) => remove(db.natGateways, p.id),

  [`GET ${V}/load-balancers`]: (p) => settle(inVpc(() => db.balancers)(p)),
  [`POST ${V}/load-balancers`]: (p, body) => {
    takeIp(body.floatingIpId);
    return add(db.balancers, { ...body, vpcId: p.vpc, status: "PENDING" });
  },
  [`DELETE ${V}/load-balancers/:id`]: (p) => remove(db.balancers, p.id),
  [`GET ${V}/load-balancers/:id/listeners`]: (p) =>
    db.listeners.filter((listener) => listener.balancerId === p.id),
  [`POST ${V}/load-balancers/:id/listeners`]: (p, body) =>
    add(db.listeners, { ...body, balancerId: p.id }),
  [`DELETE ${V}/load-balancers/:lb/listeners/:id`]: (p) => remove(db.listeners, p.id),
  [`GET ${V}/load-balancers/:id/targets`]: (p) =>
    db.targets.filter((target) => target.balancerId === p.id),
  [`POST ${V}/load-balancers/:id/targets`]: (p, body) =>
    add(db.targets, { ...body, balancerId: p.id, status: "UNHEALTHY" }),
  [`DELETE ${V}/load-balancers/:lb/targets/:id`]: (p) => remove(db.targets, p.id),

  [`GET ${D}/floating-ips`]: (p) => db.floatingIps.filter((ip) => ip.datacenterId === p.dc),
  [`POST ${D}/floating-ips`]: (p) =>
    add(db.floatingIps, {
      datacenterId: p.dc,
      ipAddress: `203.0.113.${10 + db.floatingIps.length}`,
      status: "AVAILABLE",
    }),
  [`POST ${D}/floating-ips/:id/associate`]: (p, body) =>
    Object.assign(find(db.floatingIps, p.id), {
      status: "ASSOCIATED",
      associatedVmId: body.vmId,
      associatedPrivateIp: body.privateIp,
    }),
  [`POST ${D}/floating-ips/:id/disassociate`]: (p) =>
    Object.assign(find(db.floatingIps, p.id), {
      status: "AVAILABLE",
      associatedVmId: null,
      associatedPrivateIp: null,
    }),
  [`DELETE ${D}/floating-ips/:id`]: (p) => {
    takeIp(p.id);
    remove(db.floatingIps, p.id);
  },

  [`GET ${D}/stacks`]: (p, b, q) =>
    paged(db.stacks.filter((stack) => stack.datacenterId === p.dc).map(withLease))(p, b, q),
  [`POST ${D}/stacks`]: (p, body) =>
    withLease(
      add(db.stacks, {
        ...body,
        expiresAt: newExpiry(body.expiresAt),
        datacenterId: p.dc,
        status: "ACTIVE",
      })
    ),
  [`GET ${D}/stacks/:id`]: (p) => withLease(find(db.stacks, p.id)),
  [`PUT ${D}/stacks/:id/lease`]: (p, body) =>
    setLease(find(db.stacks, p.id), "STACK", body.expiresAt),
  [`DELETE ${D}/stacks/:id/lease`]: (p) => clearLease(find(db.stacks, p.id)),
  [`PUT ${D}/stacks/:id`]: (p, body) => Object.assign(find(db.stacks, p.id), body),
  [`DELETE ${D}/stacks/:id`]: (p) => {
    if (db.vms.some((vm) => vm.stackId === p.id)) throw new Refusal(409, "Stack has active VMs");
    remove(db.stacks, p.id);
  },
  [`GET ${D}/stacks/:id/vms`]: (p, b, q) =>
    paged(db.vms.filter((vm) => vm.stackId === p.id).map(vmWithLease))(p, b, q),

  [`GET ${T}/vms`]: (p, b, q) => paged(db.vms.map(vmWithLease))(p, b, q),
  [`POST ${T}/vms`]: (p, body) => {
    const vm = add(db.vms, {
      ...body,
      tenantId: p.tenant,
      expiresAt: newExpiry(body.expires_at),
      status: body.status ?? "ACTIVE",
      datacenter_name: "Frankfurt",
    });
    return { ...vm, job: { id: randomUUID() } };
  },
  [`GET ${D}/storage-classes`]: () => ["standard"],
  [`GET ${T}/datacenters/:dc/storage-classes`]: () => ["standard", "fast"],

  [`GET ${T}/vms/:vm`]: (p) => vmWithLease(find(db.vms, p.vm)),
  [`PUT ${T}/vms/:vm/lease`]: (p, body) => setLease(find(db.vms, p.vm), "VM", body.expiresAt),
  [`DELETE ${T}/vms/:vm/lease`]: (p) => clearLease(find(db.vms, p.vm)),

  [`GET ${T}`]: (p) => ({ id: p.tenant, name: "Example", status: "ACTIVE" }),
  [`GET ${T}/lease-rules`]: () => leaseRules,
  "GET /api/v1/lease-rules/:tenant": () => leaseRules,
  "PUT /api/v1/lease-rules/:tenant": (p, body) => (leaseRules = body),
  "POST /api/v1/lease-rules/:tenant/apply": () => {
    const without = [...db.stacks, ...db.vms].filter((item) => !item.expiresAt);
    without.forEach((item) => (item.expiresAt = newExpiry()));
    return { changed: without.length };
  },

  [`GET ${T}/jobs`]: (p, b, query) => ({
    jobs: db.jobs.filter((job) => job.entityId === query.get("entityId")),
  }),
  [`GET ${T}/jobs/:id`]: (p) => readJob(p.id),
  [`POST ${T}/vms/:vm/start`]: (p) => {
    requireStatus(p.vm, "STOPPED", "VM must be stopped to start");
    requireNotExpired(p.vm);
    return powerJob(p.vm, "VM_START", "ACTIVE");
  },
  [`POST ${T}/vms/:vm/stop`]: (p) => {
    requireStatus(p.vm, "ACTIVE", "VM must be running to stop");
    return powerJob(p.vm, "VM_STOP", "STOPPED");
  },
  [`POST ${T}/vms/:vm/restart`]: (p) => {
    requireNotExpired(p.vm);
    return powerJob(p.vm, "VM_RESTART", "ACTIVE");
  },
  [`DELETE ${T}/vms/:vm`]: (p) => powerJob(p.vm, "VM_DELETE", "DELETED"),
  [`POST ${T}/vms/:vm/disks`]: (p, body) => addDevice(p.vm, "storage", "disks", body),
  [`DELETE ${T}/vms/:vm/disks/:slot`]: (p) => {
    if (Number(p.slot) === 0) throw new Refusal(409, "The boot disk cannot be removed");
    return removeDevice(p.vm, "storage", "disks", p.slot);
  },
  [`POST ${T}/vms/:vm/nics`]: (p, body) => addDevice(p.vm, "network", "nics", body),
  [`DELETE ${T}/vms/:vm/nics/:slot`]: (p) => removeDevice(p.vm, "network", "nics", p.slot),

  [`GET ${S}`]: (p) => ({
    ...find(db.datacenters, p.dc),
    settings: { providerType: "PROXMOX" },
  }),
  // A test puts VMs here that are on Proxmox and not in Muxon.
  [`POST ${S}/unmanaged-vms`]: (p, body) => add(db.unmanagedVms, body),
  [`GET ${S}/unmanaged-vms`]: () => ({ items: db.unmanagedVms }),
  [`GET ${S}/adopted-vms`]: () => ({ items: db.vms.filter((vm) => vm.adoptedAt) }),
  [`POST ${S}/adopted-vms`]: (p, body) => {
    if (body.name === "taken") throw new Refusal(409, "The tenant already has a VM named taken");
    const found = db.unmanagedVms.find((vm) => vm.externalId === body.externalId);
    remove(db.unmanagedVms, found.id);
    return add(db.vms, {
      ...found,
      name: body.name,
      tenantName: "Example",
      status: "ACTIVE",
      adoptedAt: new Date().toISOString(),
    });
  },
  [`DELETE ${S}/adopted-vms/:vm`]: (p) => {
    const { adoptedAt, tenantName, status, ...vm } = find(db.vms, p.vm);
    remove(db.vms, p.vm);
    db.unmanagedVms.push(vm);
  },
  [`GET ${T}/datacenters/:dc`]: (p) => {
    const grant = db.grants.find(
      (item) => item.datacenterId === p.dc && (item.tenantId ?? p.tenant) === p.tenant
    );
    if (!grant) throw new Refusal(404, "Not found");
    return grant;
  },

  [`GET ${S}/fabric-networks`]: () => db.fabricNetworks,
  [`POST ${S}/fabric-networks`]: (p, body) => add(db.fabricNetworks, { ...body, status: "ACTIVE" }),
  [`DELETE ${S}/fabric-networks/:id`]: (p) => remove(db.fabricNetworks, p.id),
  [`GET ${S}/public-ip-pools`]: () => db.pools,
  [`POST ${S}/public-ip-pools`]: (p, body) =>
    add(db.pools, { ...body, totalIps: 254, allocatedIps: 0, status: "ACTIVE" }),
  [`DELETE ${S}/public-ip-pools/:id`]: (p) => remove(db.pools, p.id),
  [`GET ${S}/network-edge-nodes`]: () => db.edgeNodes,
  [`POST ${S}/network-edge-nodes`]: (p, body) => add(db.edgeNodes, { ...body, status: "ACTIVE" }),
  [`PUT ${S}/network-edge-nodes/:id`]: (p, body) => Object.assign(find(db.edgeNodes, p.id), body),
  [`DELETE ${S}/network-edge-nodes/:id`]: (p) => {
    find(db.edgeNodes, p.id).status = "INACTIVE";
  },
};

/** Local accounts, the directory connection and the roles of its groups. */
Object.assign(routes, {
  "POST /test/accounts": (p, body) => add(db.accounts, body),
  "GET /api/v1/accounts": (p, b, q) => paged(db.accounts)(p, b, q),
  "POST /api/v1/accounts": (p, { password, temporary, ...body }) =>
    add(db.accounts, { ...body, source: "local", enabled: true }),
  "PATCH /api/v1/accounts/:id": (p, body) => Object.assign(find(db.accounts, p.id), body),
  "GET /api/v1/directory": () => db.directory,
  "PUT /api/v1/directory": (p, { bindPassword, ...body }) =>
    (db.directory = { ...body, configured: true }),
  "POST /api/v1/directory/test": () => ({
    success: true,
    message: "Connected and signed in to the directory",
  }),
  "GET /api/v1/directory/groups": () => ({ items: [{ name: "ops", path: "/ops" }] }),
  "GET /api/v1/directory/group-mappings": () => ({ items: db.mappings }),
  "POST /api/v1/directory/group-mappings": (p, body) => add(db.mappings, body),
  [`GET ${T}/roles`]: () => [
    { id: "r-1", name: "tenant:admin", scopeType: "tenant", immutable: true },
    { id: "r-2", name: "Auditor", scopeType: "tenant", immutable: false },
  ],
});

const table = Object.entries(routes).map(([key, handler]) => {
  const [method, path] = key.split(" ");
  return { method, pattern: new RegExp(`^${path.replace(/:(\w+)/g, "(?<$1>[^/]+)")}$`), handler };
});

async function bodyOf(request) {
  const chunks = [];
  for await (const chunk of request) chunks.push(chunk);
  const text = Buffer.concat(chunks).toString();
  return text ? JSON.parse(text) : undefined;
}

createServer(async (request, response) => {
  const url = new URL(request.url, "http://localhost");
  const send = (status, body) => {
    if (typeof body === "string") {
      response.writeHead(status, { "content-type": "text/csv" });
      return response.end(body);
    }
    response.writeHead(status, { "content-type": "application/json" });
    response.end(body === undefined ? undefined : JSON.stringify(body));
  };
  try {
    const body = await bodyOf(request);
    if (url.pathname === "/test/reset") {
      reset(body);
      return send(200, {});
    }
    if (url.pathname === "/test/requests") return send(200, requests);
    if (request.method !== "GET") {
      requests.push({ method: request.method, path: url.pathname, body });
    }
    for (const { method, pattern, handler } of table) {
      const match = method === request.method && pattern.exec(url.pathname);
      if (!match) continue;
      const result = handler(match.groups ?? {}, body, url.searchParams);
      return send(result === undefined ? 204 : request.method === "POST" ? 201 : 200, result);
    }
    // Parts of the console that these tests are not about, such as task lists.
    return send(404, { code: "NOT_FOUND", message: "Not part of the stand-in" });
  } catch (error) {
    send(error.status ?? 500, { code: "REFUSED", message: error.message });
  }
}).listen(Number(process.argv[2]));

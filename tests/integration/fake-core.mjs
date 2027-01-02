// A stand-in for Core that keeps networks, stacks and VMs in memory. It answers with the shapes and
// refusals of the real API that the console depends on, and nothing more.
// POST /test/reset empties it, and GET /test/requests lists the changes that were asked for.
import { randomUUID } from "node:crypto";
import { createServer } from "node:http";

/** One card in two mappings for sharing. The second is full, so Proxmox names no profile for it. */
const SHARED_GPUS = [
  {
    source: "a5000",
    kind: "PCI",
    description: "RTX A5000",
    count: 1,
    shared: true,
    profiles: [
      {
        id: "nvidia-660",
        name: "NVIDIA RTXA5000-8Q",
        memoryMb: 8192,
        sharesPerDevice: 3,
        sharesPerVm: 1,
      },
    ],
  },
  { source: "a5000-full", kind: "PCI", count: 1, shared: true, profiles: [] },
];

const ALLOWED = {
  contentLibrary: ["view", "write"],
  network: ["view", "create", "update", "delete", "editContents", "manageSubnetAccess"],
  stack: ["view", "create", "update", "delete"],
  vm: ["view", "create", "start", "stop", "delete", "attachIso", "resize", "snapshot"],
  placement: ["viewGroups", "manageGroups", "viewHardware", "manageHardware", "moveVms"],
  plugin: ["view", "manage"],
};

/** What Enterprise adds for showback. */
const SHOWBACK_ALLOWED = {
  showback: ["view", "viewAll", "viewPrices", "managePrices"],
  blueprint: ["view", "deploy", "managePublished", "publish"],
  approval: ["manageRules", "decideAny", "decide"],
  backup: ["managePolicies", "view", "create", "manage", "restore"],
  placement: [
    "viewGroups",
    "manageGroups",
    "viewPolicies",
    "managePolicies",
    "viewHardware",
    "manageHardware",
    "moveVms",
  ],
};

/** What the two servers of the datacenter have: 64 CPUs and 256 GB, of which VMs can have 240. */
const SERVERS = { count: 2, cpus: 64, memoryMb: 256 * 1024, usableMemoryMb: 240 * 1024 };

let db;
let requests;
let readOnly;
/** Permissions that the user lacks, such as "approval.manageRules". */
let denied;
/** Set in the Enterprise edition only. */
let license;
let leaseRules;
/** The copies of Muxon itself. */
let instances;

/** An answer that is JavaScript. */
class Script {
  constructor(code) {
    this.code = code;
  }
}

/** Ends the connection without an answer, as when a copy of Core dies. */
const DIED = Symbol("died");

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
    assignments: [],
    networkPolicy: {
      maxVpcs: 10,
      maxSubnetsPerVpc: 10,
      vpnAllowed: false,
      outboundAllowed: true,
    },
    edgeNodes: [],
    tenants: [],
    users: [],
    blueprints: [],
    published: [],
    publishNeedsApproval: false,
    priceLists: [],
    accounts: [],
    plugins: [],
    notes: [],
    providers: [],
    directory: { configured: false },
    mappings: [],
    approvalRules: [],
    approvals: [],
    uploads: [],
    backupPolicies: [],
    backupClusters: [],
    backupRules: { policyIds: [], allowNoPolicy: true, maxManualBackups: 5 },
    /** Of every VM, also of deleted ones, which the test names in `deletedVms`. */
    backups: [],
    deletedVms: [],
    templates: [{ id: "tpl-1", name: "Windows 2025", contentType: "vm_template" }],
    placementGroups: [],
    moves: [],
    hostGroups: [],
    placementPolicies: [],
    cpuTypes: [],
    deviceTypes: [],
    /** What the servers of the datacenter have. */
    hardware: {
      nodes: [
        { id: "node-1", name: "pve-1", cpuVendor: "Intel", cpuFlags: ["avx2"] },
        { id: "node-2", name: "pve-2", cpuVendor: "Intel", cpuFlags: [] },
        { id: "node-3", name: "pve-3", cpuVendor: "Intel", cpuFlags: [] },
      ].slice(0, options.servers ?? 3),
      cpuModels: ["host", "x86-64-v2-AES", "x86-64-v3", "EPYC"],
      devices: [
        { source: "l40s", kind: "PCI", description: "NVIDIA L40S", count: 2 },
        // Each mapping is one device, and one that is not plugged in counts zero.
        { source: "dongle-1", kind: "USB", description: "License key", count: 1 },
        { source: "dongle-2", kind: "USB", description: "License key", count: 1 },
        ...(options.sharedGpu ? SHARED_GPUS : []),
        ...(options.unplugged ? [{ source: options.unplugged, kind: "USB", count: 0 }] : []),
      ],
    },
    /** How much the datacenter may give out. */
    policy: { memoryRatio: null, cpuRatio: null, spareServers: 0 },
    repair: { automatic: true, preferences: false, copyLocalDisks: false, pausedUntil: null },
    settings: {},
    /** The most vCPUs that a VM can have within the quota. */
    quotaCpus: Infinity,
  };
  leaseRules = {};
  requests = [];
  readOnly = options.readOnly ?? false;
  denied = options.denied ?? [];
  license = options.license;
  instances = options.instances;
}
reset();

class Refusal extends Error {
  constructor(status, message, code = "REFUSED", details = undefined) {
    super(message);
    this.details = details;
    this.status = status;
    this.code = code;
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
    const vm = Object.assign(find(db.vms, job.entityId), {
      status: job.nextStatus,
      current_task: null,
    });
    const move = openMove(vm.id);
    if (move?.jobId === job.id || (move?.state === "WAITING" && vm.status === "STOPPED")) {
      Object.assign(move, { state: "DONE", endedAt: new Date().toISOString() });
      vm.nodeId = move.toNode.id;
    }
  }
  return job;
};

const openMove = (vmId) =>
  db.moves.find((move) => move.vmId === vmId && ["WAITING", "RUNNING"].includes(move.state));
const nodeOf = (vm) => vm.nodeId ?? "node-1";
const hasDevices = (vm) => Boolean(vm.spec?.devices?.length);
/** What the API says about moves of a VM. */
const withMoves = (vm) => ({
  ...vm,
  moveWhileRunning: !hasDevices(vm) && vm.moveWhileRunning !== false,
  moveWaiting: openMove(vm.id)?.state === "WAITING",
});
const moveTargets = (vm) => {
  const group = vm.placement_group && find(db.placementGroups, vm.placement_group.id);
  const taken = db.vms.filter(
    (other) => group && other.id !== vm.id && other.placement_group?.id === group.id
  );
  const marked = vm.status === "ACTIVE" && !withMoves(vm).moveWhileRunning;
  const targets = db.hardware.nodes
    .filter(({ id }) => id !== nodeOf(vm))
    .map(({ id, name }) => {
      const broken = taken.some((other) => nodeOf(other) === id)
        ? [`The placement group "${group.name}" keeps its VMs on different servers.`]
        : [];
      const isRequired = group?.strength === "REQUIRED";
      return {
        node: { id, name },
        reasons: isRequired ? broken : [],
        brokenPreferences: isRequired ? [] : broken,
      };
    });
  const fits = targets.filter(({ reasons }) => reasons.length === 0);
  return {
    state: marked ? "WHEN_STOPPED" : "NOW",
    reasons: marked ? ["The VM must not be moved while it runs."] : [],
    localDiskBytes: storageOf(vm.spec?.storage?.disks) * 1024 * 1024,
    currentNode: named(db.hardware.nodes, [nodeOf(vm)])[0],
    recommendedNodeId: fits[0]?.node.id ?? null,
    targets,
  };
};

const startMove = ({ vmId, targetNodeId, when }) => {
  const vm = find(db.vms, vmId);
  if (openMove(vmId)) throw new Refusal(409, "The VM is being moved already.");
  if (when === "NOW" && moveTargets(vm).state !== "NOW") {
    throw new Refusal(409, "The VM must not be moved while it runs.");
  }
  const job = when === "NOW" ? powerJob(vmId, "VM_MIGRATE", vm.status) : null;
  return add(db.moves, {
    vmId,
    vmName: vm.name,
    tenantName: "Example",
    fromNode: named(db.hardware.nodes, [nodeOf(vm)])[0],
    toNode: named(db.hardware.nodes, [targetNodeId])[0],
    state: job ? "RUNNING" : "WAITING",
    cancelRequested: false,
    progressPercentage: job ? 40 : null,
    requestedBy: "Test User",
    jobId: job?.operation_id ?? null,
  });
};

const storageOf = (disks) => (disks ?? []).reduce((sum, disk) => sum + disk.sizeMb, 0);
const sizeOf = ({ compute, storage }) => ({
  cpus: compute?.cpus ?? 1,
  memoryMb: compute?.memorySizeMb ?? 1024,
  storageMb: storageOf(storage?.disks),
});
/** Whether a rule holds these VMs. The stand-in knows the conditions on vCPUs and storage. */
const forecast = (vms) => {
  const reasons = [];
  let approver = null;
  for (const rule of db.approvalRules) {
    for (const { name, before, after } of vms) {
      const over = (key, max) =>
        max != null && after[key] > max && after[key] > (before?.[key] ?? 0);
      const reason = over("cpus", rule.maxCpus)
        ? `${after.cpus} vCPUs, more than ${rule.maxCpus} need approval`
        : over("storageMb", rule.maxStorageGb == null ? null : rule.maxStorageGb * 1024)
          ? `${after.storageMb / 1024} GB of storage, more than ${rule.maxStorageGb} need approval`
          : null;
      if (!reason) continue;
      reasons.push(name ? `${name} would have ${reason}` : reason);
      if (approver !== "PLATFORM") approver = rule.approver;
    }
  }
  return { needed: reasons.length > 0, approver, reasons };
};
const hold = (request) => {
  const item = add(db.approvals, {
    tenantId: "tenant-1",
    tenantName: "Example",
    status: "WAITING",
    approver: "TENANT",
    requester: "Test User",
    own: true,
    canDecide: false,
    vms: [],
    reasons: [],
    expiresAt: new Date(Date.now() + 14 * 24 * 60 * 60 * 1000).toISOString(),
    ...request,
  });
  const { id, status, approver, reasons, expiresAt } = item;
  return { approval: { id, status, approver, reasons, expiresAt } };
};
/** Carries a change out, unless a rule holds it. */
const govern = (kind, target, vms, note, run) => {
  const { needed, approver, reasons } = forecast(vms);
  return needed ? hold({ kind, ...target, vms, note, approver, reasons }) : run();
};
const decide = (id, status, values) => {
  const item = find(db.approvals, id);
  if (item.status !== "WAITING") throw new Refusal(409, "The request no longer waits");
  return Object.assign(item, { status, decidedAt: new Date().toISOString(), ...values });
};
const approve = (id) => {
  const item = find(db.approvals, id);
  if (item.kind === "BLUEPRINT_PUBLISH") {
    const { number } = addVersion(find(db.published, item.targetId), item.publication.notes);
    const result = { vmIds: [], jobIds: [], blueprintVersion: number };
    return decide(id, "APPROVED", { decidedBy: "Test User", result });
  }
  if (item.vms.some(({ after }) => after.cpus > db.quotaCpus)) {
    throw new Refusal(422, "The tenant has no vCPUs left in its quota");
  }
  const vmIds = item.vms.map(
    ({ name, after }) =>
      add(db.vms, {
        name,
        tenantId: item.tenantId,
        status: "ACTIVE",
        spec: { compute: { cpus: after.cpus, memorySizeMb: after.memoryMb } },
      }).id
  );
  return decide(id, "APPROVED", { decidedBy: "Test User", result: { vmIds, jobIds: [] } });
};
const listApprovals = (items, query) => {
  const found = items
    .filter((item) => !query.get("status") || item.status === query.get("status"))
    .filter((item) => query.get("mine") !== "true" || item.own)
    .filter(
      (item) => query.get("awaitingMe") !== "true" || (item.status === "WAITING" && item.canDecide)
    )
    .toReversed();
  return { items: found.slice(0, Number(query.get("size") ?? 50)), total: found.length };
};
const ruleOf = ({ templateIds, blueprintIds = [], ...body }) => ({
  ...body,
  blueprints: blueprintIds.map((id) => namedBlueprint(find(db.published, id))),
  templates: templateIds.map((id) => ({ id, name: find(db.templates, id).name })),
  currency: body.maxMonthlyCost == null ? null : db.priceLists[0].currency,
});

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

/** Each server of a blueprint has 4 vCPUs. */
const serversOf = (name, body) =>
  Array.from({ length: Number(body.inputs.servers) }, (_, index) => ({
    name: `${name}-${index + 1}`,
    after: { cpus: 4, memoryMb: 8192, storageMb: 51200 },
  }));

const T = "/api/v1/tenants/:tenant";
const V = `${T}/vpcs/:vpc`;
const D = `${T}/datacenters/:dc`;
const S = "/api/v1/datacenters/:dc";
const inVpc = (list) => (p) => list().filter((item) => item.vpcId === p.vpc);

const hostOf = (address) => Number(address.split(".")[3]);
const poolSize = ({ firstAddress, lastAddress }) =>
  hostOf(lastAddress ?? "0.0.0.254") - hostOf(firstAddress ?? "0.0.0.1") + 1;

/** The addresses of a tenant with their state. Ranges stay within one /24 here. */
const addressesOf = (tenantId, dc) =>
  db.assignments
    .filter((item) => item.tenantId === tenantId && item.datacenterId === dc)
    .flatMap(({ id, firstAddress, lastAddress }) => {
      const [first, last] = [hostOf(firstAddress), hostOf(lastAddress)];
      return Array.from({ length: last - first + 1 }, (_, index) => {
        const ipAddress = firstAddress.replace(/\d+$/, String(first + index));
        const ip = db.floatingIps.find((item) => item.ipAddress === ipAddress);
        return {
          assignmentId: id,
          ipAddress,
          state: ip ? "ALLOCATED" : "FREE",
          floatingIpId: ip?.id ?? null,
          vmId: ip?.associatedVmId ?? null,
          usedBy: ip?.associatedVmId ? "VM" : null,
        };
      });
    });
const networkPolicy = () => ({
  ...db.networkPolicy,
  usage: {
    vpcs: db.vpcs.length,
    subnetsInLargestVpc: Math.max(
      0,
      ...db.vpcs.map((vpc) => db.subnets.filter((subnet) => subnet.vpcId === vpc.id).length)
    ),
    floatingIps: db.floatingIps.length,
  },
});

const edgeNode = () => db.edgeNodes.find((node) => node.status === "ACTIVE");
const subnetsOf = (vpc) => db.subnets.filter((subnet) => subnet.vpcId === vpc.id);

const outboundBlock = (vpc) => {
  if (!db.networkPolicy.outboundAllowed) return "FORBIDDEN";
  const isReady = subnetsOf(vpc).length === 0 || edgeNode()?.capabilities.outboundAddress;
  return isReady ? null : "NO_OUTBOUND_ADDRESS";
};

const allowOutbound = ({ outboundAccess }) => {
  if (outboundAccess && !db.networkPolicy.outboundAllowed) {
    throw new Refusal(403, "The network policy of this tenant does not allow outbound access");
  }
};

const vpcModel = ({ outboundActive, ...vpc }) => ({
  ...vpc,
  outboundAccess: Boolean(vpc.outboundAccess),
  outboundStatus: !vpc.outboundAccess ? "OFF" : outboundActive ? "ACTIVE" : "PENDING",
  edgeProblem: subnetsOf(vpc).length > 1 && !edgeNode() ? "NO_EDGE_NODE" : null,
});

/** The backup summary of a VM with this policy that has no backup yet. */
const backupOf = (policyId) =>
  policyId
    ? {
        status: "WAITING",
        policy_id: policyId,
        policy_name: find(db.backupPolicies, policyId).name,
      }
    : { status: "NONE" };

const CLASSES = ["standard", "fast"].map((name) => ({ name, capabilities: {} }));
const datacenterView = (id) => {
  return {
    ...find(db.datacenters, id),
    settings: datacenterSettings(),
    _links: [
      { rel: "edit", method: "PUT", href: "", title: "Edit", enabled: !readOnly },
      {
        rel: "replaceSettings",
        href: `/api/v1/datacenters/${id}/settings`,
        method: "PUT",
        enabled: true,
      },
    ],
  };
};
const named = (list, ids = []) => ids.map((id) => ({ id, name: find(list, id).name }));
/** Gives each card in a subnet the address that it asks for, or the lowest free one. */
function giveAddresses(nics = []) {
  for (const nic of nics) {
    const subnet = nic.subnetId && find(db.subnets, nic.subnetId);
    if (!subnet || !["static", "pool"].includes(nic.ip_allocation)) continue;
    const used = [
      subnet.gatewayIp,
      ...db.vms
        .flatMap((vm) => vm.spec?.network?.nics ?? [])
        .filter((other) => other.subnetId === subnet.id)
        .map((other) => other.ip_address),
    ];
    if (nic.ip_allocation === "pool") {
      const base = subnet.cidr.replace(/\d+\/\d+$/, "");
      nic.ip_address = Array.from({ length: 254 }, (_, i) => base + (i + 1)).find(
        (address) => !used.includes(address)
      );
    } else if (used.includes(nic.ip_address)) {
      throw new Refusal(409, `${nic.ip_address} is already used in the subnet ${subnet.name}`);
    }
  }
}

const noPlace = (message, details) => new Refusal(422, message, "PLACEMENT_IMPOSSIBLE", details);
const hasServersForGroups = () => db.hardware.nodes.length >= 3;
/** Each server can hold one VM of a group that keeps its VMs apart. */
const placementGroup = (group) => {
  const vms = db.vms.filter((vm) => vm.placement_group?.id === group.id);
  const isMet = group.rule === "TOGETHER" || vms.length <= db.hardware.nodes.length;
  return {
    strength: "PREFERRED",
    ...group,
    state: isMet ? "MET" : "NOT_MET",
    vms: vms.map(({ id, name }) => ({ id, name })),
  };
};
const groupOf = (groupId) => {
  if (!groupId) return {};
  const { id, name } = find(db.placementGroups, groupId);
  return { placement_group: { id, name } };
};
const vmWithGroup = (vm) => ({
  ...withMoves(vmWithLease(vm)),
  ...vmGuarantee(vm),
  ...(vm.placement_group
    ? {
        placement_group: {
          ...vm.placement_group,
          state: placementGroup(find(db.placementGroups, vm.placement_group.id)).state,
        },
      }
    : {}),
});
const sum = (values) => values.reduce((total, value) => total + value, 0);
/** As in Core: a VM has its own guarantee, or the share of its tenant. */
const vmGuarantee = (vm) => {
  const share = db.grants[0].share;
  const compute = vm.spec?.compute;
  if (!share || !compute) return {};
  const { cpus, memorySizeMb, guaranteedCpus, guaranteedMemoryMb } = compute;
  return {
    guarantee: {
      cpus: guaranteedCpus ?? (cpus * share.cpuPercent) / 100,
      memoryMb: guaranteedMemoryMb ?? (memorySizeMb * share.memoryPercent) / 100,
      ownCpus: guaranteedCpus != null,
      ownMemory: guaranteedMemoryMb != null,
    },
  };
};
const guaranteeOf = ({ share, limits = {} }) => {
  if (!share) return undefined;
  const used = db.vms.map((vm) => vmGuarantee(vm).guarantee).filter(Boolean);
  return {
    ...share,
    cpus: ((limits.maxCpus ?? 0) * share.cpuPercent) / 100,
    memoryMb: ((limits.maxMemoryGb ?? 0) * 1024 * share.memoryPercent) / 100,
    usedCpus: sum(used.map(({ cpus }) => cpus)),
    usedMemoryMb: sum(used.map(({ memoryMb }) => memoryMb)),
  };
};
const grantView = ({ share, ...grant }) => ({
  ...grant,
  placementGroupsAvailable: hasServersForGroups(),
  ...(share ? { guarantee: guaranteeOf({ share, ...grant }) } : {}),
});
/** Refuses a guarantee of a VM above what is left for the tenant. */
const checkGuarantee = () => {
  const held = guaranteeOf(db.grants[0]);
  if (!held || held.usedMemoryMb <= held.memoryMb) return;
  throw new Refusal(
    422,
    "The tenant has less guaranteed memory left than this VM would get.",
    "GUARANTEE_EXCEEDED"
  );
};
const amounts = (installed, usable, given, limit, held, used, ratio) => ({
  installed,
  usable,
  given,
  limits: limit ?? 0,
  tenantsWithoutLimit: limit == null ? 1 : 0,
  limitsExceedHardware: (limit ?? 0) > usable,
  ...(ratio == null ? {} : { ratio }),
  ...(license ? { guaranteed: held, guaranteedToVms: used, guaranteeable: usable - held } : {}),
});
const capacitySummary = () => {
  const { limits = {} } = db.grants[0];
  const held = guaranteeOf(db.grants[0]);
  const given = (field) => sum(db.vms.map((vm) => vm.spec?.compute?.[field] ?? 0));
  const { count, cpus, memoryMb, usableMemoryMb } = SERVERS;
  return {
    serverCount: count,
    spareServers: db.policy.spareServers,
    memory: amounts(
      memoryMb,
      usableMemoryMb,
      given("memorySizeMb"),
      limits.maxMemoryGb == null ? null : limits.maxMemoryGb * 1024,
      held?.memoryMb ?? 0,
      held?.usedMemoryMb ?? 0,
      db.policy.memoryRatio
    ),
    cpu: amounts(
      cpus,
      cpus,
      given("cpus"),
      limits.maxCpus,
      held?.cpus ?? 0,
      held?.usedCpus ?? 0,
      db.policy.cpuRatio
    ),
  };
};
const datacenterSettings = () => ({
  providerType: "PROXMOX",
  ...db.settings,
  memoryOvercommitAllowed: db.policy.memoryRatio !== 1,
});
const devicesInUse = (type) =>
  db.vms
    .flatMap((vm) => vm.spec?.devices ?? [])
    .filter((device) => device.type === type)
    .reduce((sum, { count = 1 }) => sum + count, 0);
/** How many devices of a type the servers have, or shares of their cards. */
const devicesOfType = ({ sources, sharesPerDevice }) =>
  db.hardware.devices
    .filter(({ source }) => sources.includes(source))
    .reduce((sum, { count }) => sum + count * (sharesPerDevice ?? 1), 0);
/** The type that has a card of these devices. Here, both mappings for sharing have the same card. */
const splitsSameCard = ({ sources }) => {
  const isShared = (names) =>
    db.hardware.devices.some(({ source, shared }) => shared && names.includes(source));
  return isShared(sources) && db.deviceTypes.find((type) => isShared(type.sources));
};
const typeNamed = (name) => db.deviceTypes.find((type) => type.name === name);
const requireKind = (kind) => {
  if (kind === "PCI" && !license) throw new Refusal(422, "This edition has no PCI devices");
};
const requireStopped = (vm, { kind, name }, change) => {
  if (kind === "PCI" && vm.status === "ACTIVE") {
    throw new Refusal(409, `Stop the VM before you ${change} a device of the type "${name}"`);
  }
};
/** Gives the devices of a VM their numbers, and keeps the counts in its spec. */
const vmDevice = (slot, type) => {
  const { kind, profile } = typeNamed(type);
  return { slot, type, kind, shared: Boolean(profile) };
};
const setVmDevices = (vm, devices) => {
  vm.devices = devices;
  vm.spec.devices = [...new Set(devices.map(({ type }) => type))].map((type) => ({
    type,
    count: devices.filter((device) => device.type === type).length,
  }));
};
/** Refuses a VM that no server can hold. */
const checkPlacement = ({ placement_group_id: groupId, spec }) => {
  if (groupId) {
    const group = placementGroup(find(db.placementGroups, groupId));
    if (
      group.rule === "APART" &&
      group.strength === "REQUIRED" &&
      group.vms.length >= db.hardware.nodes.length
    ) {
      const message = "No server is free of the other VMs in the placement group.";
      throw noPlace(message, { placementGroup: message });
    }
  }
  const memoryMb = spec?.compute?.memorySizeMb ?? 0;
  const given = capacitySummary().memory.given;
  if (db.policy.memoryRatio === 1 && given + memoryMb > SERVERS.usableMemoryMb) {
    const message = `The datacenter has no room for a VM with ${memoryMb / 1024} GB of memory.`;
    throw noPlace(message, { memory: message });
  }
  for (const { type, count = 1 } of spec?.devices ?? []) {
    if (devicesInUse(type) + count > devicesOfType(typeNamed(type))) {
      const message = `No server has ${count} free ${type}.`;
      throw noPlace(message, { deviceType: message });
    }
  }
};
const usesHostGroup = (id) => db.placementPolicies.filter((policy) => policy.hostGroupId === id);
const hostGroup = ({ nodeIds, ...group }) => ({
  ...group,
  nodes: named(db.hardware.nodes, nodeIds),
  policies: usesHostGroup(group.id).map(({ id, name }) => ({ id, name })),
});
/** VMs whose test says which system they run, and on which server. */
const vmsOfPolicy = (policy) => db.vms.filter((vm) => policy.osTypes.includes(vm.osType));
const breaking = (policy) => {
  const { nodeIds } = find(db.hostGroups, policy.hostGroupId);
  return vmsOfPolicy(policy).filter(
    (vm) => nodeIds.includes(vm.nodeId) !== (policy.effect === "RUN_ON")
  );
};
const repairStatus = () => ({
  ...db.repair,
  state: !db.repair.automatic
    ? "OFF"
    : Date.parse(db.repair.pausedUntil) > Date.now()
      ? "PAUSED"
      : "ON",
});
/** The VMs that break a policy, or that are on one server with a VM that they keep apart from. */
const noncompliant = () => {
  const found = new Map();
  const add = (vm, rule) => {
    const outside = db.moves.find((move) => move.vmId === vm.id && move.cause === "OUTSIDE");
    const entry = found.get(vm.id) ?? {
      vmId: vm.id,
      vmName: vm.name,
      tenantId: vm.tenantId,
      tenantName: "Example",
      node: named(db.hardware.nodes, [nodeOf(vm)])[0],
      state: "PREFERENCE_NOT_MET",
      rules: [],
      since: "2027-01-02T10:00:00Z",
      cause: outside ? "MOVED_OUTSIDE" : "POLICY_CHANGED",
      outsideMove: outside,
    };
    entry.rules.push(rule);
    if (rule.required) entry.state = "NOT_COMPLIANT";
    found.set(vm.id, entry);
  };
  for (const policy of db.placementPolicies) {
    const required = policy.strength === "REQUIRED";
    for (const vm of breaking(policy)) {
      add(vm, { kind: "POLICY", id: policy.id, name: policy.name, required });
    }
  }
  for (const group of db.placementGroups.filter(({ rule }) => rule === "APART")) {
    const seen = new Set();
    for (const vm of db.vms.filter((one) => one.placement_group?.id === group.id)) {
      if (seen.has(nodeOf(vm))) {
        const required = group.strength === "REQUIRED";
        add(vm, { kind: "GROUP", id: group.id, name: group.name, required, groupRule: "APART" });
      }
      seen.add(nodeOf(vm));
    }
  }
  return [...found.values()];
};
const fixOf = ({ vmId, rules }) => {
  const vm = find(db.vms, vmId);
  const allowed = rules
    .filter(({ kind }) => kind === "POLICY")
    .map(({ id }) => find(db.hostGroups, find(db.placementPolicies, id).hostGroupId).nodeIds);
  const { state, reasons, localDiskBytes, targets } = moveTargets(vm);
  const target = targets.find(
    ({ node, reasons }) => !reasons.length && allowed.every((ids) => ids.includes(node.id))
  );
  return target
    ? { state, reasons, localDiskBytes, targetNode: target.node }
    : { state: "NEVER", reasons: ["No server can run this VM."] };
};
const counts = (policy) => ({
  vms: vmsOfPolicy(policy).length,
  broken: breaking(policy).length,
});
const placementPolicy = ({ hostGroupId, tenantIds, templateIds, deviceTypeIds, ...policy }) => ({
  ...policy,
  hostGroup: named(db.hostGroups, [hostGroupId])[0],
  tenants: named(db.tenants, tenantIds),
  templates: named(db.templates, templateIds),
  deviceTypes: named(db.deviceTypes, deviceTypeIds),
  ...counts({ hostGroupId, ...policy }),
});
const cpuType = (type) => ({
  ...type,
  nodes: db.hardware.nodes
    .filter(({ cpuFlags }) => type.flags.every((flag) => cpuFlags.includes(flag)))
    .map(({ id, name }) => ({ id, name })),
  vms: db.vms.filter((vm) => vm.spec?.compute?.cpuType === type.name).length,
});
const deviceType = (type) => ({
  ...type,
  profileChecked: type.profile
    ? db.hardware.devices.some(({ profiles }) => profiles?.some(({ id }) => id === type.profile))
    : null,
  nodes: [
    {
      id: "node-1",
      name: "pve-1",
      total: devicesOfType(type),
      used: devicesInUse(type.name),
    },
  ],
  missing: db.hardware.devices
    .filter(({ source, count }) => count === 0 && type.sources.includes(source))
    .map(({ source }) => {
      const vm = db.vms.find((one) => one.devices?.some((device) => device.type === type.name));
      return {
        node: { id: "node-1", name: "pve-1" },
        source,
        vm: vm ? { id: vm.id, name: vm.name } : null,
      };
    }),
  vms: db.vms.filter((vm) => vm.spec?.devices?.some((device) => device.type === type.name)).length,
});
/** The calls to list, add, change and delete the objects of a datacenter. */
const objectRoutes = (path, list, view, checkDelete = () => {}) => ({
  [`GET ${path}`]: () => list().map(view),
  [`POST ${path}`]: (p, body) => view(add(list(), body)),
  [`PUT ${path}/:id`]: (p, body) => view(Object.assign(find(list(), p.id), body)),
  [`DELETE ${path}/:id`]: (p) => {
    checkDelete(p.id);
    remove(list(), p.id);
  },
});

const backupJob = (backupId, vmId, jobType) => ({
  backupId,
  jobId: deviceJob(vmId, jobType).operation_id,
});
const savePolicy = (body, id) => {
  if (db.backupPolicies.some((policy) => policy.name === body.name && policy.id !== id)) {
    throw new Refusal(409, `There is a backup policy ${body.name}`);
  }
  const targets = body.targets.map((target) => {
    const cluster = find(db.backupClusters, target.clusterId);
    const storage = cluster.storages.find(({ name }) => name === target.storage);
    if (body.enabled && storage.missingRights.length > 0) {
      throw new Refusal(422, `Muxon lacks ${storage.missingRights.join(", ")} in Proxmox`);
    }
    return { ...target, clusterName: cluster.name, timeZones: [], nextRunAt: null };
  });
  return { ...body, targets };
};
const countedPolicy = (policy) => {
  const vms = db.vms.filter((vm) => vm.backup?.policy_id === policy.id);
  const overdueCount = vms.filter((vm) => vm.backup.status === "OVERDUE").length;
  return { ...policy, vmCount: vms.length, overdueCount, tenantCount: 1 };
};
const vmBackups = (vm) => {
  const { status, policy_id, policy_name, reason, last_backup_at, next_backup_at } =
    vm.backup ?? backupOf();
  const policy = db.backupPolicies.find(({ id }) => id === policy_id);
  return {
    status,
    policyId: policy_id,
    policyName: policy_name,
    reason,
    lastBackupAt: last_backup_at,
    nextBackupAt: next_backup_at,
    outdated: false,
    retentionBy: policy?.retention.managedBy ?? null,
    maxManualBackups: db.backupRules.maxManualBackups,
    backups: db.backups.filter((backup) => backup.vmId === vm.id),
  };
};

const routes = {
  // Before the policies, because an ID could be "preview".
  [`POST ${S}/placement-policies/preview`]: (p, body) => counts(body),
  ...objectRoutes(`${D}/placement-groups`, () => db.placementGroups, placementGroup),
  [`POST ${D}/placement-groups`]: (p, body) => {
    if (!hasServersForGroups()) {
      throw new Refusal(
        422,
        "Placement groups need a datacenter with at least three servers",
        "PLACEMENT_GROUP_NEEDS_THREE_NODES"
      );
    }
    return placementGroup(add(db.placementGroups, body));
  },
  ...objectRoutes(
    `${S}/host-groups`,
    () => db.hostGroups,
    hostGroup,
    (id) => {
      const [policy] = usesHostGroup(id);
      if (policy) throw new Refusal(409, `Placement policy ${policy.name} uses this host group`);
    }
  ),
  ...objectRoutes(`${S}/placement-policies`, () => db.placementPolicies, placementPolicy),
  ...objectRoutes(`${S}/cpu-types`, () => db.cpuTypes, cpuType),
  ...objectRoutes(`${S}/device-types`, () => db.deviceTypes, deviceType),
  [`POST ${S}/device-types`]: (p, body) => {
    requireKind(body.kind);
    const other = splitsSameCard(body);
    if (other) {
      throw new Refusal(
        409,
        `The device type "${other.name}" has one of the same cards, and a card can be split in one way only`
      );
    }
    return deviceType(add(db.deviceTypes, body));
  },
  [`GET ${S}/hardware`]: () => db.hardware,
  [`GET ${S}/repair`]: () => repairStatus(),
  [`PUT ${S}/repair`]: (p, body) => {
    db.repair = { pausedUntil: null, ...body };
    return repairStatus();
  },
  [`GET ${S}/noncompliant-vms`]: (p, body, query) => ({
    items: noncompliant().map((broken) => {
      const open = openMove(broken.vmId);
      const withFix = query?.get("withFix") === "true" && !open;
      return { ...broken, openMove: open, fix: withFix ? fixOf(broken) : undefined };
    }),
  }),
  [`POST ${S}/noncompliant-vms/fix`]: (p, { vmIds }) => ({
    items: vmIds.map((vmId) => {
      const broken = noncompliant().find((one) => one.vmId === vmId);
      const fix = broken && fixOf(broken);
      if (!fix) return { vmId, error: "The VM does not break a rule in this datacenter." };
      if (fix.state === "NEVER") return { vmId, error: fix.reasons.join(" ") };
      return { vmId, move: startMove({ vmId, targetNodeId: fix.targetNode.id, when: fix.state }) };
    }),
  }),
  [`GET ${D}/hardware-types`]: () => ({
    cpuTypes: db.cpuTypes.map((type) => ({
      name: type.name,
      description: type.description,
      isDefault: type.isDefault,
      available: cpuType(type).nodes.length > 0,
    })),
    deviceTypes: db.deviceTypes.map(({ name, description, kind, profile }) => ({
      name,
      description,
      kind,
      shared: Boolean(profile),
      limit: db.grants[0].limits?.devices?.[name] ?? 0,
      used: devicesInUse(name),
      available: true,
    })),
  }),
  [`PUT ${D}/placement-groups/:group/vms/:vm`]: (p) => {
    Object.assign(find(db.vms, p.vm), groupOf(p.group));
    return placementGroup(find(db.placementGroups, p.group));
  },
  [`DELETE ${D}/placement-groups/:group/vms/:vm`]: (p) => {
    delete find(db.vms, p.vm).placement_group;
    return placementGroup(find(db.placementGroups, p.group));
  },

  "GET /api/v1/backup-policies": () => db.backupPolicies.map(countedPolicy),
  "POST /api/v1/backup-policies": (p, body) =>
    countedPolicy(add(db.backupPolicies, savePolicy(body))),
  "PUT /api/v1/backup-policies/:id": (p, body) =>
    countedPolicy(Object.assign(find(db.backupPolicies, p.id), savePolicy(body, p.id))),
  "DELETE /api/v1/backup-policies/:id": (p) => {
    if (countedPolicy(find(db.backupPolicies, p.id)).vmCount > 0) {
      throw new Refusal(409, "VMs use this policy");
    }
    remove(db.backupPolicies, p.id);
  },
  "GET /api/v1/backup-policies/:id/vms": (p) =>
    db.vms
      .filter((vm) => vm.backup?.policy_id === p.id)
      .map((vm) => ({
        id: vm.id,
        name: vm.name,
        tenantId: vm.tenantId,
        tenantName: "Example",
        status: vm.backup.status,
        lastBackupAt: vm.backup.last_backup_at,
      })),
  "GET /api/v1/backup-clusters": () => db.backupClusters.map(({ id, name }) => ({ id, name })),
  "GET /api/v1/backup-clusters/:id": (p) => find(db.backupClusters, p.id),
  "POST /test/backup-clusters": (p, body) =>
    add(db.backupClusters, { nodes: [], storages: [], otherJobs: [], ...body }),
  "GET /api/v1/backup-rules/:tenant": () => db.backupRules,
  "PUT /api/v1/backup-rules/:tenant": (p, { applyToExisting, ...rules }) => {
    db.backupRules = rules;
    if (applyToExisting) {
      for (const vm of db.vms.filter((item) => !item.backup?.policy_id)) {
        vm.backup = backupOf(rules.defaultPolicyId);
      }
    }
    return rules;
  },
  [`GET ${T}/backup-policies`]: () => ({
    policies: db.backupPolicies
      .filter(({ id }) => db.backupRules.policyIds.includes(id))
      .map((policy) => ({ ...policy, datacenterAccessIds: db.grants.map(({ id }) => id) })),
    defaultPolicyId: db.backupRules.defaultPolicyId ?? null,
    allowNoPolicy: db.backupRules.allowNoPolicy,
    maxManualBackups: db.backupRules.maxManualBackups,
  }),
  "POST /test/backups": (p, body) =>
    add(db.backups, { kind: "SCHEDULED", status: "AVAILABLE", encrypted: false, ...body }),
  "POST /test/deleted-vms": (p, body) => add(db.deletedVms, body),
  [`GET ${T}/deleted-vm-backups`]: () =>
    db.deletedVms.map(({ id, ...vm }) => ({
      ...vm,
      vmId: id,
      backups: db.backups.filter((backup) => backup.vmId === id),
    })),
  [`GET ${T}/vms/:vm/backups`]: (p) => vmBackups(find(db.vms, p.vm)),
  [`POST ${T}/vms/:vm/backups`]: (p, body) => {
    const backup = add(db.backups, {
      vmId: p.vm,
      kind: "MANUAL",
      status: "AVAILABLE",
      encrypted: false,
      madeAt: new Date().toISOString(),
      note: body.note,
    });
    return backupJob(backup.id, p.vm, "VM_BACKUP");
  },
  [`PUT ${T}/vms/:vm/backup-policy`]: (p, body) => {
    const vm = find(db.vms, p.vm);
    vm.backup = backupOf(body.policyId);
    return vmBackups(vm);
  },
  [`POST ${T}/vms/:vm/restore`]: (p, body) => {
    const vm = find(db.vms, p.vm);
    if (!["STOPPED", "ERROR"].includes(vm.status)) throw new Refusal(409, "The VM is not stopped");
    if (body.vmName !== vm.name) throw new Refusal(422, "This is not the name of the VM");
    return { vmId: vm.id, jobId: backupJob(body.backupId, vm.id, "VM_RESTORE").jobId };
  },
  [`DELETE ${T}/backups/:id`]: (p) => {
    const { vmId } = find(db.backups, p.id);
    remove(db.backups, p.id);
    return backupJob(p.id, vmId, "VM_BACKUP_DELETE");
  },
  [`POST ${T}/backups/:id/restore`]: (p, body) => {
    const { cpus, memoryMb, diskMb } = find(db.backups, p.id);
    const after = { cpus, memoryMb, storageMb: diskMb };
    const vms = [{ name: body.name, after }];
    return govern("VM_RESTORE", { targetName: body.name }, vms, body.approvalNote, () => {
      const vm = add(db.vms, {
        name: body.name,
        tenantId: p.tenant,
        status: "STOPPED",
        spec: { compute: { cpus, memorySizeMb: memoryMb } },
        backup: backupOf(body.backupPolicyId),
      });
      return { vmId: vm.id, jobId: deviceJob(vm.id, "VM_RESTORE").operation_id };
    });
  },
  "GET /api/v1/info": () => ({
    edition: license ? "enterprise" : "core",
    capabilities: license
      ? [
          "cost.showback",
          "governance.leases",
          "governance.approvals",
          "governance.blueprints",
          "data.backup",
          "compute.placement",
          "compute.guarantees",
          "compute.placement_groups",
          "compute.device_types",
        ]
      : ["compute.placement_groups", "compute.device_types"],
  }),
  "GET /api/v1/system/instances": () => {
    if (!instances) throw new Refusal(503, "The database does not answer");
    return instances;
  },
  "PUT /test/instances": (p, body) => (instances = body),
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
          Object.fromEntries(
            flags.map((flag) => [
              flag,
              (!readOnly || flag === "view") && !denied.includes(`${bucket}.${flag}`),
            ])
          ),
        ]
      )
    ),
  // A test puts Proxmox clusters here. The nodes with a fingerprint have an unknown certificate.
  "POST /api/v1/providers": (p, body) =>
    add(db.providers, { type: "PROXMOX", status: "ACTIVE", additionalEndpoints: [], ...body }),
  "GET /api/v1/providers/:id": (p) => ({
    ...find(db.providers, p.id),
    _links: [{ rel: "update", method: "PATCH", href: "", title: "Update", enabled: !readOnly }],
  }),
  "PATCH /api/v1/providers/:id": (p, body) => {
    const provider = find(db.providers, p.id);
    for (const { endpoint, tlsFingerprint } of body.additionalEndpoints ?? []) {
      const node = provider.nodes.find((candidate) => candidate.endpoint === endpoint);
      if (!node) {
        throw new Refusal(
          400,
          `${endpoint} does not belong to the Proxmox cluster of ${provider.endpoint}`
        );
      }
      if (node.fingerprint && node.fingerprint !== tlsFingerprint) {
        throw new Refusal(
          400,
          `Could not check ${endpoint}: The server's certificate is not trusted (its issuer is unknown). SHA-256 fingerprint: ${node.fingerprint}`
        );
      }
    }
    return Object.assign(provider, body);
  },
  "GET /api/v1/providers/:id/node-addresses": (p) => ({
    items: find(db.providers, p.id).nodes.map(({ node, endpoint, online, inUse }) => ({
      node,
      endpoint,
      online,
      inUse,
    })),
  }),
  "GET /api/v1/providers/:id/node-clusters": () => ({ items: [] }),
  "GET /api/v1/providers/:id/nodes": () => ({ items: [] }),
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
  [`POST ${T}/cost-estimates`]: (p, body) => ({
    ...estimate(body.vms),
    approval: forecast(
      body.vms.map(({ cpus, memoryMb, disks, vmId }) => ({
        before: vmId && sizeOf(find(db.vms, vmId).spec),
        after: { cpus, memoryMb, storageMb: storageOf(disks) },
      }))
    ),
  }),
  [`GET ${T}/blueprints`]: () => db.blueprints,
  [`POST ${T}/blueprints`]: (p, body) => add(db.blueprints, body),
  [`POST ${T}/blueprints/:id/cost-estimates`]: (p, body) => ({
    ...estimate(Array(body.inputs.servers).fill({ disks: [{ sizeMb: 51200 }] })),
    approval: forecast(
      serversOf(body.stackName, body).map((vm) => ({ ...vm, name: body.stackName && vm.name }))
    ),
  }),
  [`POST ${T}/blueprints/:id/deploy`]: (p, body) =>
    govern(
      "BLUEPRINT_DEPLOY",
      { targetId: p.id, targetName: body.stackName },
      serversOf(body.stackName, body),
      body.approvalNote,
      () => {
        throw new Refusal(501, "The stand-in cannot deploy");
      }
    ),

  "GET /api/v1/approval-rules": () => db.approvalRules,
  "POST /api/v1/approval-rules": (p, body) => add(db.approvalRules, ruleOf(body)),
  "GET /api/v1/approval-rules/blueprints": (p, b, query) =>
    db.published
      .filter(({ tenantId }) => !tenantId || tenantId === query.get("tenantId"))
      .map(namedBlueprint),
  "PUT /api/v1/approval-rules/:id": (p, body) =>
    Object.assign(find(db.approvalRules, p.id), ruleOf(body)),
  "DELETE /api/v1/approval-rules/:id": (p) => remove(db.approvalRules, p.id),
  // A test adds the request of someone else here, and sets the quota.
  "POST /test/approval-requests": (p, body) =>
    add(db.approvals, {
      ...body,
      status: "WAITING",
      own: false,
      canDecide: true,
      expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
    }),
  "POST /test/quota": (p, body) => {
    db.quotaCpus = body.cpus;
    return {};
  },
  "POST /api/v1/approval-requests/:id/cancel": (p) => decide(p.id, "CANCELLED", {}),
  "GET /api/v1/approval-requests": (p, b, query) => listApprovals(db.approvals, query),
  "GET /api/v1/approval-requests/:id": (p) => find(db.approvals, p.id),
  "POST /api/v1/approval-requests/:id/approve": (p) => approve(p.id),
  "POST /api/v1/approval-requests/:id/reject": (p, body) =>
    decide(p.id, "REJECTED", { decidedBy: "Test User", decisionReason: body.reason }),
  [`GET ${T}/approval-requests`]: (p, b, query) =>
    listApprovals(
      db.approvals.filter((item) => item.tenantId === p.tenant),
      query
    ),
  [`GET ${T}/approval-requests/:id`]: (p) => find(db.approvals, p.id),
  [`POST ${T}/approval-requests/:id/approve`]: (p) => approve(p.id),
  [`POST ${T}/approval-requests/:id/reject`]: (p, body) =>
    decide(p.id, "REJECTED", { decidedBy: "Test User", decisionReason: body.reason }),
  [`POST ${T}/approval-requests/:id/cancel`]: (p) => decide(p.id, "CANCELLED", {}),

  "GET /api/v1/platform/content-libraries": () => ({ items: [{ id: "lib-1", name: "Images" }] }),
  "GET /api/v1/platform/content-libraries/lib-1/items": () => ({ items: db.templates }),
  "GET /api/v1/platform/content-libraries/lib-1": () => ({
    id: "lib-1",
    name: "Images",
    libraryType: "local",
  }),
  "POST /api/v1/platform/content-libraries/lib-1/items": (p, body) =>
    add(db.templates, { ...body, contentStatus: "pending" }),
  "POST /api/v1/platform/content-libraries/lib-1/items/:item/uploads": (p, body) =>
    add(db.uploads, { itemId: p.item, totalSize: body.totalSize, uploadedBytes: 0, attempts: 0 }),
  "GET /api/v1/platform/content-libraries/lib-1/items/:item/uploads/:id": (p) =>
    find(db.uploads, p.id),
  // The copy of Core that gets the first part dies before it has stored it.
  "PUT /api/v1/platform/content-libraries/lib-1/items/:item/uploads/:id": (p, body) => {
    const upload = find(db.uploads, p.id);
    if (++upload.attempts === 1) return DIED;
    upload.uploadedBytes += body.length;
    return {};
  },
  "POST /api/v1/platform/content-libraries/lib-1/items/:item/uploads/:id/complete": (p) => {
    const upload = find(db.uploads, p.id);
    if (upload.uploadedBytes !== upload.totalSize) {
      throw new Refusal(400, "Upload incomplete");
    }
    find(db.templates, p.item).contentStatus = "available";
  },

  "GET /api/v1/datacenters": (p, b, q) => paged(db.datacenters)(p, b, q),
  [`GET ${T}/datacenters`]: (p, b, q) => paged(db.grants.map(grantView))(p, b, q),
  [`POST ${T}/datacenters`]: (p, body) => add(db.grants, body),

  [`GET ${T}/vpcs`]: (p, b, q) => ({
    ...paged(() => db.vpcs.map(vpcModel))(p, b, q),
    outboundAllowed: db.networkPolicy.outboundAllowed,
  }),
  [`POST ${T}/vpcs`]: (p, body) => {
    if (db.vpcs.some((vpc) => vpc.name === body.name)) {
      throw new Refusal(409, `VPC with name '${body.name}' already exists`);
    }
    allowOutbound(body);
    const vpc = add(db.vpcs, { ...body, status: "ACTIVE" });
    const table = add(db.routeTables, { vpcId: vpc.id, name: "main", isMain: true });
    add(db.routes, { routeTableId: table.id, destinationCidr: vpc.cidr, targetType: "LOCAL" });
    return vpc;
  },
  [`GET ${V}`]: (p) => {
    const vpc = find(db.vpcs, p.vpc);
    const model = { ...vpcModel(vpc), outboundBlockedBy: outboundBlock(vpc) };
    // The edge node applies the change after the first look.
    vpc.outboundActive = Boolean(vpc.outboundAccess) && !model.edgeProblem;
    return model;
  },
  [`PUT ${V}`]: (p, body) => {
    const vpc = find(db.vpcs, p.vpc);
    if (body.outboundAccess && !vpc.outboundAccess) {
      allowOutbound(body);
      if (outboundBlock(vpc)) throw new Refusal(422, "An edge node has no outbound address");
    }
    return vpcModel(Object.assign(vpc, body));
  },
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
  [`GET ${D}/public-addresses`]: (p) => addressesOf(p.tenant, p.dc),
  [`POST ${D}/floating-ips`]: (p, body) => {
    const own = addressesOf(p.tenant, p.dc);
    const free = own.filter(({ state }) => state === "FREE").map(({ ipAddress }) => ipAddress);
    if (body.ipAddress && !free.includes(body.ipAddress)) {
      throw new Refusal(409, `CONFLICT: the address ${body.ipAddress} is not available`);
    }
    if (own.length === 0) throw new Refusal(422, "No address", "NO_PUBLIC_ADDRESS");
    if (free.length === 0) throw new Refusal(422, "All are used", "PUBLIC_ADDRESSES_USED");
    return add(db.floatingIps, {
      datacenterId: p.dc,
      ipAddress: body.ipAddress ?? free[0],
      status: "AVAILABLE",
    });
  },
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
    const { placement_group_id: groupId, ...values } = structuredClone(body);
    checkPlacement(body);
    const create = () => {
      giveAddresses(values.spec?.network?.nics);
      const vm = add(db.vms, {
        ...values,
        ...groupOf(groupId),
        tenantId: p.tenant,
        expiresAt: newExpiry(body.expires_at),
        status: body.status ?? "ACTIVE",
        datacenter_name: "Frankfurt",
        ...(license && !body.backup
          ? { backup: backupOf(body.backup_policy_id ?? db.backupRules.defaultPolicyId) }
          : {}),
      });
      if (body.spec?.devices) {
        const types = body.spec.devices.flatMap(({ type, count = 1 }) => Array(count).fill(type));
        setVmDevices(
          vm,
          types.map((type, slot) => vmDevice(slot, type))
        );
      }
      try {
        checkGuarantee();
      } catch (refusal) {
        remove(db.vms, vm.id);
        throw refusal;
      }
      return { ...vm, job: { id: randomUUID() } };
    };
    if (!body.spec) return create();
    const vms = [{ name: body.name, after: sizeOf(body.spec) }];
    return govern("VM_CREATE", { targetName: body.name }, vms, body.approval_note, create);
  },
  [`POST ${T}/vms/:vm/resize`]: (p, body) => {
    const vm = find(db.vms, p.vm);
    const before = sizeOf(vm.spec);
    const after = {
      ...before,
      cpus: body.cpus ?? before.cpus,
      memoryMb: body.memorySizeMb ?? before.memoryMb,
    };
    const target = { targetId: vm.id, targetName: vm.name };
    const vms = [{ name: vm.name, before, after }];
    return govern("VM_RESIZE", target, vms, body.approvalNote, () => {
      Object.assign(vm.spec.compute, { cpus: after.cpus, memorySizeMb: after.memoryMb });
      return deviceJob(vm.id, "VM_RESIZE");
    });
  },
  [`GET ${D}/storage-classes`]: () => ["standard"],
  [`GET ${T}/datacenters/:dc/storage-classes`]: () => ["standard", "fast"],

  [`GET ${T}/vms/:vm`]: (p) => vmWithGroup(find(db.vms, p.vm)),
  [`PATCH ${T}/vms/:vm`]: (p, body) => {
    const vm = find(db.vms, p.vm);
    if (body.moveWhileRunning && hasDevices(vm)) {
      throw new Refusal(409, "A VM with devices cannot be moved while it runs");
    }
    return withMoves(Object.assign(vm, body));
  },
  [`GET ${S}/vms/:vm/move-targets`]: (p) => moveTargets(find(db.vms, p.vm)),
  [`GET ${S}/vm-moves`]: () => ({ items: db.moves.toReversed() }),
  [`POST ${S}/vm-moves`]: (p, body) => startMove(body),
  [`POST ${S}/vm-moves/:move/cancel`]: (p) => {
    const move = find(db.moves, p.move);
    if (move.state === "RUNNING") find(db.vms, move.vmId).current_task = null;
    return Object.assign(move, { state: "CANCELLED", endedAt: new Date().toISOString() });
  },
  [`PUT ${T}/vms/:vm/lease`]: (p, body) => {
    const vm = find(db.vms, p.vm);
    const renewals = vm.renewals ?? 0;
    const isLater = vm.expiresAt && Date.parse(body.expiresAt) > Date.parse(vm.expiresAt);
    if (isLater && renewals >= (leaseRules.renewalsWithoutApproval ?? Infinity)) {
      return hold({
        kind: "VM_LEASE_RENEW",
        targetId: vm.id,
        targetName: vm.name,
        lease: { from: vm.expiresAt, to: body.expiresAt, renewals },
        note: body.approvalNote,
        reasons: ["Every renewal needs approval"],
      });
    }
    return setLease(vm, "VM", body.expiresAt);
  },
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
  [`POST ${T}/vms/:vm/disks`]: (p, { approvalNote, ...disk }) => {
    const vm = find(db.vms, p.vm);
    const before = sizeOf(vm.spec);
    const after = { ...before, storageMb: before.storageMb + disk.sizeMb };
    const target = { targetId: vm.id, targetName: vm.name };
    const vms = [{ name: vm.name, before, after }];
    return govern("VM_DISK_ADD", target, vms, approvalNote, () =>
      addDevice(p.vm, "storage", "disks", disk)
    );
  },
  [`DELETE ${T}/vms/:vm/disks/:slot`]: (p) => {
    if (Number(p.slot) === 0) throw new Refusal(409, "The boot disk cannot be removed");
    return removeDevice(p.vm, "storage", "disks", p.slot);
  },
  [`POST ${T}/vms/:vm/nics`]: (p, body) => addDevice(p.vm, "network", "nics", body),
  [`DELETE ${T}/vms/:vm/nics/:slot`]: (p) => removeDevice(p.vm, "network", "nics", p.slot),

  [`POST ${T}/vms/:vm/devices`]: (p, { type }) => {
    const vm = find(db.vms, p.vm);
    requireStopped(vm, typeNamed(type), "add");
    if (devicesInUse(type) >= (db.grants[0].limits?.devices?.[type] ?? 0)) {
      throw new Refusal(422, `The limit for ${type} is used up`, "QUOTA_EXCEEDED");
    }
    if (devicesInUse(type) >= devicesOfType(typeNamed(type))) {
      const message =
        `The server of the VM "${vm.name}" cannot give it this device: it has no free device of ` +
        `the type "${type}". Ask an administrator to move the VM to another server.`;
      throw noPlace(message, { deviceType: message });
    }
    const devices = vm.devices ?? [];
    const slot = Math.max(-1, ...devices.map((device) => device.slot)) + 1;
    setVmDevices(vm, [...devices, vmDevice(slot, type)]);
    return deviceJob(vm.id, "VM_ADD_DEVICE");
  },
  [`DELETE ${T}/vms/:vm/devices/:slot`]: (p) => {
    const vm = find(db.vms, p.vm);
    const device = vm.devices.find(({ slot }) => slot === Number(p.slot));
    requireStopped(vm, { kind: device.kind, name: device.type }, "remove");
    setVmDevices(
      vm,
      vm.devices.filter((other) => other !== device)
    );
    return deviceJob(vm.id, "VM_REMOVE_DEVICE");
  },

  [`GET ${S}`]: (p) => datacenterView(p.dc),
  [`PUT ${S}/settings`]: (p, { memoryOvercommitAllowed: allowed, ...body }) => {
    const name = body.defaultStorageClass;
    if (name && !CLASSES.some((storageClass) => storageClass.name === name)) {
      throw new Refusal(422, `The default storage class "${name}" does not exist`);
    }
    if (name && body.storageClasses?.length > 0 && !body.storageClasses.includes(name)) {
      throw new Refusal(
        422,
        `The default storage class "${name}" is not one of the storage classes of the datacenter`
      );
    }
    // Like Core, which keeps the memory of the servers when it is left out.
    db.settings = { hostMemoryMb: db.settings.hostMemoryMb, ...body };
    if (allowed !== undefined && allowed !== (db.policy.memoryRatio !== 1)) {
      db.policy.memoryRatio = allowed ? null : 1;
    }
    return datacenterSettings();
  },
  "GET /api/v1/storage-classes": () => ({ items: CLASSES }),
  "GET /api/v1/storage-classes/:name/provider-storage": (p) => ({
    items: [
      {
        id: `storage-${p.name}`,
        name: p.name === "fast" ? "local-lvm" : "ceph",
        providerType: "PROXMOX",
        capabilities: { shared: p.name !== "fast" },
      },
    ],
  }),
  [`GET ${T}/datacenters/:dc/effective`]: (p) => ({
    datacenter: datacenterView(p.dc),
    grant: grantView(db.grants.find((grant) => grant.datacenterId === p.dc)),
    effectiveSettings: datacenterView(p.dc).settings,
  }),
  [`GET ${S}/capacity-summary`]: () => capacitySummary(),
  [`GET ${S}/capacity-policy`]: () => db.policy,
  [`PUT ${S}/capacity-policy`]: (p, body) => Object.assign(db.policy, body),
  [`PUT ${D}/guarantee`]: (p, share) => {
    const [grant] = db.grants;
    const before = grant.share;
    if (share.memoryPercent > 0 && db.policy.memoryRatio === null) {
      throw new Refusal(422, "Guaranteed memory needs a memory ratio in this datacenter.");
    }
    grant.share = share;
    if (capacitySummary().memory.guaranteeable < 0) {
      grant.share = before;
      throw new Refusal(422, "The servers cannot guarantee this much.", "CAPACITY_EXCEEDED");
    }
    return guaranteeOf(grant);
  },
  [`PUT ${T}/vms/:vm/guarantee`]: (p, { cpus, memoryMb }) => {
    const { compute } = find(db.vms, p.vm).spec;
    const before = { ...compute };
    Object.assign(compute, { guaranteedCpus: cpus, guaranteedMemoryMb: memoryMb });
    try {
      checkGuarantee();
    } catch (refusal) {
      Object.assign(compute, { guaranteedMemoryMb: undefined }, before);
      throw refusal;
    }
    return vmGuarantee(find(db.vms, p.vm)).guarantee;
  },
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
  [`PATCH ${T}/datacenters/:dc`]: (p, body) => Object.assign(db.grants[0], body),
  [`GET ${T}/datacenters/:dc`]: (p) => {
    const grant = db.grants.find(
      (item) => item.datacenterId === p.dc && (item.tenantId ?? p.tenant) === p.tenant
    );
    if (!grant) throw new Refusal(404, "Not found");
    return grantView(grant);
  },

  [`GET ${S}/fabric-networks`]: () => {
    const answer = db.fabricNetworks.map((network) => ({ ...network }));
    // The worker has finished by the next time.
    db.fabricNetworks = db.fabricNetworks.filter((network) => network.state !== "DELETING");
    db.fabricNetworks
      .filter((network) => network.state === "CREATING")
      .forEach((network) =>
        network.config.underlayBridge === "vmbr9"
          ? Object.assign(network, {
              state: "ERROR",
              lastError: "node 'pve2' has no IPv4 address on bridge 'vmbr9'.",
            })
          : Object.assign(network, { state: "READY", status: "ACTIVE", lastError: null })
      );
    return answer;
  },
  [`POST ${S}/fabric-networks`]: (p, body) =>
    add(
      db.fabricNetworks,
      body.config?.manageZone
        ? {
            ...body,
            manageZone: true,
            externalId: "mxabc234",
            status: "INACTIVE",
            state: "CREATING",
          }
        : { ...body, status: "ACTIVE", state: "READY" }
    ),
  [`POST ${S}/fabric-networks/:id/provision`]: (p) => {
    const network = find(db.fabricNetworks, p.id);
    network.config.underlayBridge = "vmbr0";
    return Object.assign(network, { state: "CREATING", lastError: null });
  },
  [`DELETE ${S}/fabric-networks/:id`]: (p) => {
    const network = find(db.fabricNetworks, p.id);
    if (network.manageZone) network.state = "DELETING";
    else remove(db.fabricNetworks, p.id);
  },
  [`GET ${S}/public-ip-pools`]: () => db.pools,
  [`POST ${S}/public-ip-pools`]: (p, body) =>
    add(db.pools, {
      ...body,
      datacenterId: p.dc,
      totalIps: poolSize(body),
      allocatedIps: 0,
      status: "ACTIVE",
    }),
  [`PUT ${S}/public-ip-pools/:id`]: (p, body) => {
    const pool = find(db.pools, p.id);
    const changed = { firstAddress: null, lastAddress: null, ...body };
    return Object.assign(pool, changed, { totalIps: poolSize(changed) });
  },
  [`DELETE ${S}/public-ip-pools/:id`]: (p) => {
    if (db.assignments.some(({ poolId }) => poolId === p.id)) {
      throw new Refusal(409, "CONFLICT: addresses of the pool are assigned to tenants");
    }
    remove(db.pools, p.id);
  },
  [`GET ${S}/public-ip-pools/:id/assignments`]: (p) =>
    db.assignments.filter(({ poolId }) => poolId === p.id),
  [`POST ${S}/public-ip-pools/:id/assignments`]: (p, body) =>
    add(db.assignments, {
      ...body,
      poolId: p.id,
      datacenterId: p.dc,
      tenantName: db.tenants.find(({ id }) => id === body.tenantId)?.name,
    }),
  [`DELETE ${S}/public-ip-pools/:pool/assignments/:id`]: (p) => {
    const used = addressesOf(find(db.assignments, p.id).tenantId, p.dc).find(
      ({ assignmentId, state }) => assignmentId === p.id && state === "ALLOCATED"
    );
    if (used) throw new Refusal(409, `CONFLICT: ${used.ipAddress} is a floating IP of the tenant`);
    remove(db.assignments, p.id);
  },
  "GET /api/v1/admin/tenants/:tenant/public-ip-assignments": (p) =>
    db.assignments.filter(({ tenantId }) => tenantId === p.tenant),
  "GET /api/v1/admin/tenants/:tenant/network-policy": () => networkPolicy(),
  "PUT /api/v1/admin/tenants/:tenant/network-policy": (p, body) => {
    Object.assign(db.networkPolicy, body);
    if (!body.outboundAllowed) db.vpcs.forEach((vpc) => (vpc.outboundAccess = false));
    return networkPolicy();
  },
  [`GET ${S}/network-edge-nodes`]: () => {
    const answer = structuredClone(db.edgeNodes);
    // The worker has finished by the next time.
    db.edgeNodes = db.edgeNodes.filter((node) => node.deployment?.state !== "DELETING");
    db.edgeNodes
      .filter((node) => ["CREATING", "UPDATING"].includes(node.deployment?.state))
      .forEach((node) => {
        node.status = "ACTIVE";
        Object.assign(node.deployment, {
          state: "READY",
          vmId: (node.deployment.vmId ?? 899) + 1,
          imageVersion: node.deployment.vmId ? "3.25.1-2" : "3.25.1-1",
          updateAvailable: !node.deployment.vmId,
        });
      });
    return answer;
  },
  [`GET ${S}/edge-node-locations`]: () => [
    { name: "pve1", online: true, bridges: ["vmbr0", "vmbr1"], storages: ["local-lvm"] },
    { name: "pve2", online: true, bridges: ["vmbr0"], storages: ["local-lvm", "nas"] },
    { name: "pve3", online: false, bridges: [], storages: [], problem: "The node is off" },
  ],
  [`POST ${S}/managed-edge-nodes`]: (p, body) => {
    if (db.edgeNodes.length) {
      throw new Refusal(409, "CONFLICT: the datacenter already has an edge node. Delete it first.");
    }
    return add(db.edgeNodes, {
      name: body.name,
      host: body.managementAddress.split("/")[0],
      type: "STANDARD",
      status: "INACTIVE",
      managed: true,
      capabilities: { upstreamNextHop: body.upstreamNextHop ?? body.managementGateway },
      deployment: { state: "CREATING", node: body.node, storage: body.storage },
      networkCardsUsed: 0,
      networkCardsMax: 30,
      vpcCount: 0,
    });
  },
  [`POST ${S}/network-edge-nodes/:id/rebuild`]: (p, body) => {
    const node = find(db.edgeNodes, p.id);
    Object.assign(node.deployment, body, { state: "UPDATING" });
    return node;
  },
  [`POST ${S}/network-edge-nodes/:id/deactivate`]: (p) =>
    Object.assign(find(db.edgeNodes, p.id), { status: "INACTIVE", deactivated: true }),
  [`POST ${S}/network-edge-nodes/:id/activate`]: (p) =>
    Object.assign(find(db.edgeNodes, p.id), { status: "ACTIVE", deactivated: false }),
  [`POST ${S}/network-edge-nodes`]: (p, body) => add(db.edgeNodes, { ...body, status: "ACTIVE" }),
  [`PUT ${S}/network-edge-nodes/:id`]: (p, body) => Object.assign(find(db.edgeNodes, p.id), body),
  [`DELETE ${S}/network-edge-nodes/:id`]: (p) => {
    const node = find(db.edgeNodes, p.id);
    if (node.vpcCount) throw new Refusal(409, "CONFLICT: a VPC uses this edge node");
    if (node.managed) node.deployment.state = "DELETING";
    else remove(db.edgeNodes, p.id);
  },
};

/** Published blueprints. The stand-in reads only the inputs of a definition, one value per line. */
const ALL_ACTIONS = [
  "RESIZE",
  "DISKS",
  "NETWORK_CARDS",
  "SNAPSHOTS",
  "ISO",
  "PUBLISH_TEMPLATE",
  "DELETE",
];
const inputsOf = (definition) => {
  const inputs = [];
  const lines = /^inputs:\n((?: .*\n|\n)*)/m.exec(`${definition}\n`)?.[1] ?? "";
  for (const [, indent, key, text] of lines.matchAll(/^( +)(\w+):[ ]?(.*)$/gm)) {
    const value = /^(\d+|true|false)$/.test(text) ? JSON.parse(text) : text;
    if (indent.length === 2) inputs.push({ name: key });
    else inputs.at(-1)[key] = value;
  }
  return inputs.map((input) => ({
    ...input,
    secret: input.secret ?? false,
    required: input.default === undefined,
  }));
};
const namedBlueprint = ({ id, name, tenantId }) => ({
  id,
  name,
  owner: tenantId ? "TENANT" : "PLATFORM",
});
const newestOf = (item) => item.versions.find(({ retired }) => !retired);
const contentOf = ({ definition, form, allowedActions }) => ({ definition, form, allowedActions });
const addVersion = (item, notes) => {
  const version = {
    ...contentOf(item),
    inputs: inputsOf(item.definition),
    number: item.versions.length + 1,
    notes,
    publishedAt: new Date().toISOString(),
    publishedBy: "Test User",
    retired: false,
  };
  item.versions.unshift(version);
  return version;
};
const waitingFor = (item) =>
  db.approvals.find(({ targetId, status }) => targetId === item.id && status === "WAITING")?.id;
const managed = (item) => ({
  ...item,
  owner: item.tenantId ? "TENANT" : "PLATFORM",
  inputs: inputsOf(item.definition),
  stacks: db.stacks.filter((stack) => stack.blueprintId === item.id).length,
  sharing: item.tenantId ? null : item.sharing,
  publishNeedsApproval: db.publishNeedsApproval,
  waitingRequestId: waitingFor(item),
});
const draftOf = ({ revision, ...body }) => {
  const names = inputsOf(body.definition).map(({ name }) => name);
  const missing = body.form?.sections
    .flatMap((section) => section.inputs)
    .find((name) => !names.includes(name));
  if (missing) {
    throw new Refusal(
      400,
      `The form names the input ${missing}, which the definition does not have`
    );
  }
  return { ...body, updatedAt: new Date().toISOString(), updatedBy: "Test User" };
};
const isOffered = (item, tenantId) =>
  newestOf(item) &&
  (item.tenantId
    ? item.tenantId === tenantId
    : item.sharing.allTenants || item.sharing.tenantIds.includes(tenantId));
const findOffered = (p) => {
  const item = find(db.published, p.id);
  if (!isOffered(item, p.tenant)) throw new Refusal(404, "Not found");
  return item;
};
for (const [base, ownerOf] of [
  ["/api/v1/published-blueprints", () => undefined],
  [`${T}/managed-blueprints`, (p) => p.tenant],
]) {
  const own = (p) => {
    const item = find(db.published, p.id);
    if (item.tenantId !== ownerOf(p)) throw new Refusal(404, "Not found");
    return item;
  };
  const retire = (retired) => (p) =>
    Object.assign(
      own(p).versions.find(({ number }) => number === Number(p.number)),
      { retired }
    );
  Object.assign(routes, {
    [`GET ${base}`]: (p) => ({
      publishNeedsApproval: db.publishNeedsApproval,
      items: db.published
        .filter((item) => item.tenantId === ownerOf(p))
        .map((item) => ({
          ...managed(item),
          latestVersion: newestOf(item)?.number,
          draftChanged:
            !newestOf(item) ||
            JSON.stringify(contentOf(newestOf(item))) !== JSON.stringify(contentOf(item)),
          sharedWithAll: item.sharing.allTenants,
          sharedWith: item.sharing.tenantIds.length,
        })),
    }),
    [`POST ${base}`]: (p, body) =>
      managed(
        add(db.published, {
          form: { sections: [], conditions: [] },
          allowedActions: ALL_ACTIONS,
          ...draftOf(body),
          tenantId: ownerOf(p),
          revision: 1,
          sharing: { allTenants: false, tenantIds: [] },
          versions: [],
        })
      ),
    [`GET ${base}/:id`]: (p) => managed(own(p)),
    [`PUT ${base}/:id`]: (p, body) => {
      const item = own(p);
      if (body.revision !== item.revision) {
        throw new Refusal(409, "The draft was saved in the meantime by Alex. Load it again.");
      }
      return managed(Object.assign(item, draftOf(body), { revision: item.revision + 1 }));
    },
    [`DELETE ${base}/:id`]: (p) => {
      if (managed(own(p)).stacks > 0) throw new Refusal(409, "1 stack was deployed from it");
      remove(db.published, p.id);
    },
    [`POST ${base}/:id/versions`]: (p, body) => {
      const item = own(p);
      if (body.revision !== item.revision) throw new Refusal(409, "The draft has changed");
      if (!db.publishNeedsApproval) return addVersion(item, body.notes);
      const newest = newestOf(item);
      return hold({
        kind: "BLUEPRINT_PUBLISH",
        tenantId: item.tenantId,
        tenantName: item.tenantId && "Example",
        approver: item.tenantId ? "TENANT" : "PLATFORM",
        targetId: item.id,
        targetName: item.name,
        publication: {
          owner: managed(item).owner,
          notes: body.notes,
          draft: contentOf(item),
          newest: newest && { ...contentOf(newest), version: newest.number },
        },
        reasons: ["Every new version of a published blueprint needs approval"],
      });
    },
    [`GET ${base}/:id/versions/:number`]: (p) =>
      own(p).versions.find(({ number }) => number === Number(p.number)),
    [`POST ${base}/:id/versions/:number/retire`]: retire(true),
    [`POST ${base}/:id/versions/:number/restore`]: retire(false),
  });
}
Object.assign(routes, {
  "PUT /api/v1/published-blueprints/:id/sharing": (p, sharing) =>
    managed(Object.assign(find(db.published, p.id), { sharing })),
  "PUT /api/v1/blueprint-settings": (p, body) => {
    db.publishNeedsApproval = body.publishNeedsApproval;
    return body;
  },
  // A test lets someone else ask for the version that waits.
  "POST /test/approval-requests/:id/of-someone-else": (p) =>
    Object.assign(find(db.approvals, p.id), { requester: "Alex", own: false, canDecide: true }),
  [`GET ${T}/published-blueprints`]: (p) =>
    db.published
      .filter((item) => isOffered(item, p.tenant))
      .map((item) => {
        const { number, definition, ...version } = newestOf(item);
        return { ...managed(item), ...version, definition: undefined, version: number };
      }),
  [`POST ${T}/published-blueprints/:id/cost-estimates`]: (p, body) => {
    const item = findOffered(p);
    const isNamed = db.approvalRules.some((rule) =>
      rule.blueprints.some(({ id }) => id === item.id)
    );
    return {
      ...estimate([{ disks: [{ sizeMb: 51200 }] }]),
      approval: isNamed
        ? { needed: true, approver: "TENANT", reasons: [`The blueprint ${item.name}`] }
        : { needed: false, reasons: [] },
    };
  },
  [`POST ${T}/published-blueprints/:id/deploy`]: (p, body) => {
    const item = findOffered(p);
    if (body.inputs.domain === "invalid") {
      throw new Refusal(400, "inputs.domain does not match the pattern of the blueprint");
    }
    const version = item.versions.find(({ number }) => number === body.version);
    const stack = add(db.stacks, {
      name: body.stackName,
      datacenterId: "dc-1",
      status: "ACTIVE",
      blueprintId: item.id,
      version: version.number,
    });
    const vm = add(db.vms, {
      name: `${body.stackName}-web`,
      tenantId: p.tenant,
      stackId: stack.id,
      status: "ACTIVE",
      spec: {
        compute: { cpus: 2, memorySizeMb: 4096 },
        storage: { disks: [{ sizeMb: 20480, slot: 0 }] },
        network: { nics: [{ slot: 0 }] },
      },
      restricted_actions: ALL_ACTIONS.filter((action) => !version.allowedActions.includes(action)),
    });
    return {
      stackId: stack.id,
      stackName: stack.name,
      datacenterId: "dc-1",
      vms: [{ resource: "web", id: vm.id, name: vm.name, status: "PENDING" }],
    };
  },
  [`GET ${T}/stacks/:id/published-blueprint`]: (p) => {
    const { blueprintId, version } = find(db.stacks, p.id);
    const item = find(db.published, blueprintId);
    return {
      ...namedBlueprint(item),
      blueprintId,
      version,
      latestVersion: newestOf(item)?.number,
    };
  },
});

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

/** The code of the pages of plugins, as Core delivers it. */
const PAGES = {
  notes: `
    export async function mount(element, context) {
      const list = document.createElement("ul");
      const load = async () => {
        const { items } = await context.api("/notes");
        list.replaceChildren(...items.map(({ text }) => {
          const row = document.createElement("li");
          row.textContent = text;
          return row;
        }));
      };
      const heading = document.createElement("h1");
      heading.textContent = "Notes of " + context.tenant.name;
      element.append(heading, list);
      if (context.permissions.includes("notes:write")) {
        const button = document.createElement("button");
        button.textContent = "Add note";
        button.onclick = async () => {
          try {
            await context.api("/notes", { method: "POST", body: { text: "First" } });
            await load();
            context.notify("success", "The note was added");
          } catch (error) {
            context.notify("error", error.message);
          }
        };
        const open = document.createElement("button");
        open.textContent = "Show VMs";
        open.onclick = () => context.navigate("/tenant/vms");
        element.append(button, open);
      }
      await load();
      return () => { window.notesEnded = true; };
    }`,
  overview: `
    export function mount(element, context) {
      const style = document.createElement("style");
      style.textContent = "h1 { color: rgb(1, 2, 3); }";
      const heading = document.createElement("h1");
      heading.textContent = "Overview, " + context.theme;
      element.append(style, heading);
    }`,
  tab: `
    export async function mount(element, context) {
      const { notes } = await context.api("/overview", { query: { tenant: context.tenant.id } });
      element.append(context.tenant.name + " has " + notes + " notes");
    }`,
  broken: `
    export function mount() {
      throw new Error("The plugin forgot something");
    }`,
};

const isActive = ({ status }) => status === "ACTIVE" || status === "DEGRADED";

function activate(plugin, body) {
  const { acceptedCapabilities: accepted, whenUnavailable } = body;
  const missing = plugin.capabilities.filter((c) => !c.optional && !accepted.includes(c.type));
  const problem =
    missing.length > 0
      ? `The plugin needs these capabilities, which were not accepted: ${missing.map((c) => c.type)}`
      : plugin.grpcAddress.startsWith("down")
        ? "Cannot reach the plugin at down:9100"
        : null;
  if (problem) {
    plugin.lastError = problem;
    throw new Refusal(422, problem, "PLUGIN_NOT_ACCEPTED");
  }
  for (const capability of plugin.capabilities) {
    capability.accepted = accepted.includes(capability.type);
  }
  return Object.assign(plugin, {
    status: "ACTIVE",
    lastError: null,
    whenUnavailable: whenUnavailable ?? plugin.whenUnavailable,
  });
}

/** A tenant that is not the first one has no permission for anything of a plugin. */
const pluginModules = (tenantId) =>
  db.plugins.filter(isActive).flatMap((plugin) =>
    plugin.modules
      .filter(({ place }) => (place === "tenant-navigation") === Boolean(tenantId))
      .filter(() => !tenantId || tenantId === "tenant-1")
      .filter(({ id }) => !denied.includes(`${plugin.name}.${id}`))
      .map((module) => ({
        ...module,
        plugin: plugin.name,
        pluginName: plugin.displayName,
        moduleUrl: `/api/v1/ui/modules/${module.id}.js`,
        targetKinds: [],
        permissions: readOnly ? ["notes:read"] : ["notes:read", "notes:write"],
      }))
  );

const working = (name) => {
  const plugin = db.plugins.find((each) => each.name === name && isActive(each));
  if (!plugin) throw new Refusal(404, "Not found");
  return plugin;
};

const CERTIFICATE = { certificate: "CERT", privateKey: "KEY", caCertificate: "CA" };

Object.assign(routes, {
  "GET /api/v1/admin/plugins": () => db.plugins,
  "POST /api/v1/admin/plugins": (p, { manifest: { metadata, spec } }) => {
    if (!metadata?.name) throw new Refusal(400, "metadata.name is missing", "INVALID_MANIFEST");
    const first = !db.plugins.some(({ name }) => name === metadata.name);
    const config = (type) => spec.capabilities.find((c) => c.type === type)?.config;
    const plugin = add(db.plugins, {
      ...metadata,
      source: "EXTERNAL",
      status: "REGISTERED",
      whenUnavailable: "ALLOW",
      grpcAddress: spec.grpc.address,
      capabilities: spec.capabilities.map(({ type, optional = false, config: of }) => ({
        type,
        optional,
        accepted: false,
        supported: true,
        kinds: of?.kinds ?? [],
      })),
      permissions: (spec.permissions ?? []).map((permission) => ({ roles: [], ...permission })),
      routes: config("api")?.routes ?? [],
      modules: config("ui-extension")?.modules ?? [],
    });
    return { plugin, certificate: first ? CERTIFICATE : null };
  },
  "POST /api/v1/admin/plugins/:id/activate": (p, body) => activate(find(db.plugins, p.id), body),
  "PATCH /api/v1/admin/plugins/:id": (p, body) => activate(find(db.plugins, p.id), body),
  "POST /api/v1/admin/plugins/:id/disable": (p) =>
    Object.assign(find(db.plugins, p.id), { status: "DISABLED" }),
  "DELETE /api/v1/admin/plugins/:id": (p) => remove(db.plugins, p.id),
  "POST /api/v1/admin/plugins/:id/reset-certificates": () => CERTIFICATE,
  "POST /api/v1/admin/plugins/:id/health-check": (p) => {
    const plugin = find(db.plugins, p.id);
    plugin.lastHealthCheck = { checkedAt: new Date().toISOString(), healthy: true };
    return { healthy: true, statusMessage: "ok" };
  },
  "GET /api/v1/ui/extensions": (p, b, query) => ({ modules: pluginModules(query.get("tenantId")) }),
  "GET /api/v1/ui/modules/:file": (p) => {
    const code = PAGES[p.file.replace(/\.js$/, "")];
    if (!code) throw new Refusal(404, "Not found");
    return new Script(code);
  },
  [`GET ${T}/plugins/:name/notes`]: (p) => {
    working(p.name);
    return { items: db.notes.filter(({ tenantId }) => tenantId === p.tenant) };
  },
  [`POST ${T}/plugins/:name/notes`]: (p, { text }) => {
    working(p.name);
    if (db.notes.length > 0) throw new Refusal(409, "There is a note already");
    return add(db.notes, { text, tenantId: p.tenant });
  },
  "GET /api/v1/plugins/:name/overview": (p, b, query) => {
    working(p.name);
    return { notes: db.notes.filter(({ tenantId }) => tenantId === query.get("tenant")).length };
  },
});

const table = Object.entries(routes).map(([key, handler]) => {
  const [method, path] = key.split(" ");
  return { method, pattern: new RegExp(`^${path.replace(/:(\w+)/g, "(?<$1>[^/]+)")}$`), handler };
});

async function bodyOf(request) {
  const chunks = [];
  for await (const chunk of request) chunks.push(chunk);
  if (request.headers["content-type"] === "application/octet-stream") return Buffer.concat(chunks);
  const text = Buffer.concat(chunks).toString();
  return text ? JSON.parse(text) : undefined;
}

createServer(async (request, response) => {
  const url = new URL(request.url, "http://localhost");
  const send = (status, body) => {
    if (body instanceof Script) {
      response.writeHead(status, { "content-type": "text/javascript" });
      return response.end(body.code);
    }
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
      if (result === DIED) return request.socket.destroy();
      if (result?.approval?.id) return send(202, result);
      return send(result === undefined ? 204 : request.method === "POST" ? 201 : 200, result);
    }
    // Parts of the console that these tests are not about, such as task lists.
    return send(404, { code: "NOT_FOUND", message: "Not part of the stand-in" });
  } catch (error) {
    send(error.status ?? 500, {
      code: error.code ?? "REFUSED",
      message: error.message,
      details: error.details,
    });
  }
}).listen(Number(process.argv[2]));

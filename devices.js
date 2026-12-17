// Cisco network icons from draw.io's own library: [icon, width, height, what the AI is told it is].
// "rect:" icons sit inside Cisco's framed tile; the others are drawn on their own.
const icons = {
  cloud: ["cloud", 92, 58, "internet, WAN, MPLS or public cloud"],
  router: ["rect:router", 56, 56, "router"],
  l3switch: ["rect:l3_switch", 56, 56, "core, distribution or other layer 3 switch"],
  switch: ["rect:l2_switch", 56, 56, "access or other layer 2 switch"],
  firewall: ["rect:firewall", 72, 56, "firewall"],
  vpn: ["rect:vpn_concentrator", 72, 56, "VPN gateway"],
  ips: ["rect:ips_ids", 72, 56, "IPS or IDS"],
  loadbalancer: ["rect:load_balancer", 72, 56, "load balancer"],
  ap: ["wireless_access_point2", 56, 56, "Wi-Fi access point"],
  wlc: ["rect:wireless_lan_controller", 72, 56, "wireless LAN controller"],
  server: ["server2", 34, 60, "server"],
  database: ["rect:database_relational", 56, 56, "database"],
  storage: ["rect:storage", 72, 56, "storage, NAS or SAN"],
  pc: ["workstation2", 62, 50, "PC or workstation"],
  laptop: ["laptop2", 68, 48, "laptop"],
  printer: ["printer2", 58, 52, "printer"],
  phone: ["ip_phone2", 62, 54, "IP phone"],
  mobile: ["cell_phone2", 28, 56, "mobile phone or tablet"],
  camera: ["surveillance_camera2", 67, 52, "security camera"],
  user: ["user2", 54, 54, "person or group of users"],
  hypervisor: ["rect:hypervisor", 56, 56, "virtualisation host or virtual machine"],
  site: ["branch2", 60, 56, "a whole site or building drawn as one item"],
  appliance: ["rect:set_top", 72, 56, "any other equipment or service, such as a PLC, sensor, UPS, controller or cloud service"]
};

export const devices = Object.fromEntries(Object.entries(icons).map(([kind, [icon, width, height, about]]) => {
  const [name, tile] = icon.split(":").reverse();
  // The Cisco cloud is nearly invisible on white, so use draw.io's standard one.
  const shape = kind === "cloud" ? "shape=cloud" : tile ? `shape=mxgraph.cisco19.rect;prIcon=${name}` : `shape=mxgraph.cisco19.${name}`;
  const paint = kind === "cloud" ? "fillColor=#dcecfa;strokeColor=#005073" : "fillColor=#ffffff;strokeColor=#005073";
  return [kind, { width, height, about, style: `${shape};${paint};aspect=fixed;` }];
}));

// Link types: what they are called in the colour key, and how they are drawn.
export const linkTypes = {
  lan: { name: "LAN", color: "#5d5b54", about: "ordinary data link, access, uplink or trunk" },
  wan: { name: "WAN", color: "#0f766e", about: "internet, MPLS or provider circuit" },
  vpn: { name: "VPN tunnel", color: "#b3266e", dashed: true, about: "VPN tunnel" },
  ha: { name: "HA", color: "#c46200", about: "firewall or router high-availability link, control or data" },
  isl: { name: "Switch interconnect", color: "#6b46a8", about: "link joining a switch pair: VSX ISL, vPC peer-link, stack, VSL" },
  heartbeat: { name: "Heartbeat", color: "#6b46a8", dashed: true, about: "keepalive or heartbeat link of a switch pair" },
  mgmt: { name: "Management", color: "#2f7d95", dashed: true, about: "out-of-band management" },
  storage: { name: "Storage", color: "#8a5a2b", about: "storage, iSCSI or Fibre Channel" },
  wireless: { name: "Wireless", color: "#0f766e", dashed: true, about: "radio link" },
  logical: { name: "Logical session", color: "#3f51b5", dashed: true, about: "a relationship that is not a cable, such as a BGP or OSPF neighbour, a cluster or a dependency" },
  flow: { name: "Traffic flow", color: "#1f2933", arrow: true, about: "traffic or a message going one way, drawn as an arrow" },
  other: { name: "Other", color: "#5d5b54", about: "unknown" }
};
// Each link bundle gets its own colour.
export const bundleColors = ["#1f66c7", "#2c8640", "#a8327d", "#8a6d00"];

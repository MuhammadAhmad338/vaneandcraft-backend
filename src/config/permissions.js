const ALL = [
  "dashboard:view",
  "products:read",
  "products:write",
  "products:delete",
  "categories:write",
  "inventory:read",
  "inventory:write",
  "orders:read",
  "orders:write",
  "customers:read",
  "customers:write",
  "coupons:write",
  "reviews:moderate",
  "settings:write",
  "staff:manage",
];

export const ROLE_PERMISSIONS = {
  customer: [],
  super_admin: ALL,
  // Admins run the store but cannot manage staff accounts or roles.
  admin: ALL.filter((p) => p !== "staff:manage"),
  order_manager: ["dashboard:view", "orders:read", "orders:write", "customers:read", "products:read"],
  inventory_manager: [
    "dashboard:view",
    "products:read",
    "products:write",
    "categories:write",
    "inventory:read",
    "inventory:write",
  ],
};

export const ADMIN_ROLES = ["super_admin", "admin", "order_manager", "inventory_manager"];

export function permissionsFor(role) {
  return ROLE_PERMISSIONS[role] ?? [];
}

export function hasPermission(role, permission) {
  return permissionsFor(role).includes(permission);
}

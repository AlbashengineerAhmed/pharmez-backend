export enum RoleSlug {
  SUPER_ADMIN = 'super_admin',
  ADMIN = 'admin',
  PHARMACY_OWNER = 'pharmacy_owner',
  PHARMACIST = 'pharmacist',
  CUSTOMER = 'customer',
  DELIVERY_AGENT = 'delivery_agent',
  SUPPORT_AGENT = 'support_agent',
}

export enum AccountStatus {
  ACTIVE = 'active',
  SUSPENDED = 'suspended',
  PENDING = 'pending',
}

export enum TokenType {
  ACCESS = 'access',
  REFRESH = 'refresh',
}

export interface ITokenPayload {
  sub: string;
  email: string;
  role: RoleSlug;
  jti: string;
  tokenType: TokenType;
  familyId?: string;
  iat?: number;
  exp?: number;
}

export interface IAuthenticatedUser {
  _id: string;
  email: string;
  name: string;
  phone?: string;
  avatarUrl?: string;
  role: RoleSlug;
  roleId?: string;
  pharmacyId?: string;
  permissions: string[];
  status: AccountStatus;
}

export interface PaginationMeta {
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export interface PaginatedResult<T> {
  items: T[];
  meta: PaginationMeta;
}

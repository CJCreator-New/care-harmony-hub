import type { UserRole as _UserRole } from './rbac';
export type UserRole = _UserRole;

export interface User {
  id: string;
  email: string;
  username: string;
  firstName: string;
  lastName: string;
  role: UserRole;
  avatar?: string;
  hospitalId?: string;
  hospitalName?: string;
  createdAt: string;
}

export interface Hospital {
  id: string;
  name: string;
  address: string;
  city: string;
  state: string;
  zip: string;
  phone: string;
  email: string;
  licenseNumber: string;
  roles: UserRole[];
  createdAt: string;
}

export type Role = 'admin' | 'doctor' | 'patient';

export interface User {
  id: number;
  role: Role;
  fullName: string;
  email: string;
}


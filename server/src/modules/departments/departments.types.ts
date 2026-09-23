export interface CreateDepartmentDto {
  name: string;
  managerId?: string;
}

export interface AssignManagerDto {
  managerId: string;
}

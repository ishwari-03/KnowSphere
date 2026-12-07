import { DepartmentRole, PrismaClient, Role } from '@prisma/client';
import bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

async function main() {
  console.log('🌱 Starting KnowSphere Database Seeding...');

  // Clean up existing data for clean re-seeding
  await prisma.user.deleteMany();
  await prisma.department.deleteMany();
  await prisma.organization.deleteMany();

  const defaultPassword = await bcrypt.hash('Password123!', 10);

  // 1. Create Demo Organization
  const org = await prisma.organization.create({
    data: {
      name: 'Acme Corp',
    },
  });

  console.log(`🏢 Created Organization: ${org.name} (ID: ${org.id})`);

  // 2. Create Organization Admin
  const adminUser = await prisma.user.create({
    data: {
      email: 'admin@acme.com',
      name: 'Eleanor Vance (Org Admin)',
      password: defaultPassword,
      role: Role.ADMIN,
      organizationId: org.id,
      mustChangePassword: false,
    },
  });
  await prisma.organization.update({
    where: { id: org.id },
    data: { primaryAdminId: adminUser.id },
  });

  // 3. Departments & Associated Staff
  const departmentsData = [
    {
      name: 'Engineering',
      manager: { name: 'Alex Rivera', email: 'eng.manager@acme.com' },
      employee: { name: 'Sam Techie', email: 'eng.emp@acme.com' },
    },
    {
      name: 'HR',
      manager: { name: 'Sarah Jenkins', email: 'hr.manager@acme.com' },
      employee: { name: 'David People', email: 'hr.emp@acme.com' },
    },
    {
      name: 'IT',
      manager: { name: 'Marcus Vance', email: 'it.manager@acme.com' },
      employee: { name: 'Elena Code', email: 'it.emp@acme.com' },
    },
    {
      name: 'Finance',
      manager: { name: 'Rachel Green', email: 'finance.manager@acme.com' },
      employee: { name: 'Tom Ledger', email: 'finance.emp@acme.com' },
    },
  ];

  const credentials: Array<{ role: string; department: string; name: string; email: string; pass: string }> = [
    {
      role: 'ADMIN',
      department: 'All (Org Level)',
      name: adminUser.name,
      email: adminUser.email,
      pass: 'Password123!',
    },
  ];

  for (const deptData of departmentsData) {
    // Create department
    const dept = await prisma.department.create({
      data: {
        name: deptData.name,
        organizationId: org.id,
      },
    });

    // Create Manager User
    const managerUser = await prisma.user.create({
      data: {
        email: deptData.manager.email,
        name: deptData.manager.name,
        password: defaultPassword,
        role: Role.EMPLOYEE,
        organizationId: org.id,
        departmentId: dept.id,
        mustChangePassword: false,
      },
    });

    // Link Manager to Department
    await prisma.department.update({
      where: { id: dept.id },
      data: { managerId: managerUser.id },
    });
    await prisma.departmentMembership.create({
      data: {
        userId: managerUser.id,
        departmentId: dept.id,
        role: DepartmentRole.MANAGER,
      },
    });

    // Create Employee User
    const employeeUser = await prisma.user.create({
      data: {
        email: deptData.employee.email,
        name: deptData.employee.name,
        password: defaultPassword,
        role: Role.EMPLOYEE,
        organizationId: org.id,
        departmentId: dept.id,
        mustChangePassword: false,
      },
    });
    await prisma.departmentMembership.create({
      data: {
        userId: employeeUser.id,
        departmentId: dept.id,
        role: DepartmentRole.EMPLOYEE,
      },
    });

    credentials.push(
      {
        role: 'MANAGER',
        department: deptData.name,
        name: managerUser.name,
        email: managerUser.email,
        pass: 'Password123!',
      },
      {
        role: 'EMPLOYEE',
        department: deptData.name,
        name: employeeUser.name,
        email: employeeUser.email,
        pass: 'Password123!',
      }
    );
  }

  console.log('\n================================================================');
  console.log('🎉 KNOWSPHERE SEEDING COMPLETED SUCCESSFULLY!');
  console.log('================================================================');
  console.log('\n🔑 DEMO USER CREDENTIALS (Default Password for ALL: Password123!)\n');
  console.table(credentials);
  console.log('================================================================\n');
}

main()
  .catch((e) => {
    console.error('❌ Seeding failed:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });

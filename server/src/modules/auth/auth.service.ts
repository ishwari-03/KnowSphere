import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { db } from '../../config/db';
import { env } from '../../config/env';
import { AppError } from '../../middleware/error.middleware';
import { RegisterDto, LoginDto, AuthResponse, UserResponse, ChangePasswordDto } from './auth.types';

export class AuthService {
  private createToken(userId: string): string {
    return jwt.sign({ userId }, env.JWT_SECRET, { expiresIn: '7d' });
  }

  private formatUserResponse(
    user: any,
    isPrimaryAdmin: boolean,
    selectedDepartmentId?: string | null
  ): UserResponse {
    const memberships = user.departmentMemberships
      .filter((membership: any) => membership.department.organizationId === user.organizationId)
      .map((membership: any) => ({
        id: membership.department.id,
        name: membership.department.name,
        role: membership.role,
      }));
    const activeMembership = memberships.find(
      (membership: any) => membership.id === selectedDepartmentId
    ) || memberships[0];

    return {
      id: user.id,
      email: user.email,
      name: user.name,
      role: isPrimaryAdmin ? 'ADMIN' : activeMembership?.role || 'EMPLOYEE',
      isPrimaryAdmin,
      organizationId: user.organizationId,
      organizationName: user.organization.name,
      departmentId: isPrimaryAdmin ? selectedDepartmentId || null : activeMembership?.id || null,
      departmentName: isPrimaryAdmin
        ? user.organization.departments?.find((department: any) => department.id === selectedDepartmentId)?.name || null
        : activeMembership?.name || null,
      departmentMemberships: memberships,
      mustChangePassword: user.mustChangePassword,
    };
  }

  async register(data: RegisterDto): Promise<AuthResponse> {
    const existingUser = await db.user.findUnique({
      where: { email: data.email },
    });

    if (existingUser) {
      throw new AppError('User with this email already exists.', 409);
    }

    const hashedPassword = await bcrypt.hash(data.password, 10);

    // Transaction creates Organization + First ADMIN User atomically
    const { organization, user } = await db.$transaction(async (tx) => {
      const org = await tx.organization.create({
        data: {
          name: data.orgName,
        },
      });

      const adminUser = await tx.user.create({
        data: {
          email: data.email,
          name: data.adminName,
          password: hashedPassword,
          role: 'ADMIN',
          organizationId: org.id,
        },
      });

      const organizationWithPrimaryAdmin = await tx.organization.update({
        where: { id: org.id },
        data: { primaryAdminId: adminUser.id },
      });

      return { organization: organizationWithPrimaryAdmin, user: adminUser };
    });

    const token = this.createToken(user.id);
    const userResponse = this.formatUserResponse(
      { ...user, organization, departmentMemberships: [] },
      true,
      null
    );
    return { token, user: userResponse };
  }

  async login(data: LoginDto): Promise<AuthResponse> {
    const user = await db.user.findUnique({
      where: { email: data.email },
      include: {
        organization: true,
        departmentMemberships: {
          include: { department: true },
          orderBy: { departmentId: 'asc' },
        },
      },
    });

    if (!user) {
      throw new AppError('Invalid email or password credentials.', 401);
    }

    const isPasswordValid = await bcrypt.compare(data.password, user.password);
    if (!isPasswordValid) {
      throw new AppError('Invalid email or password credentials.', 401);
    }

    const token = this.createToken(user.id);
    const userResponse = this.formatUserResponse(
      user,
      user.organization.primaryAdminId === user.id
    );
    return { token, user: userResponse };
  }

  async getMe(userId: string, selectedDepartmentId?: string | null): Promise<UserResponse> {
    const user = await db.user.findUnique({
      where: { id: userId },
      include: {
        organization: true,
        departmentMemberships: {
          include: { department: true },
          orderBy: { departmentId: 'asc' },
        },
      },
    });

    if (!user) {
      throw new AppError('User not found.', 404);
    }

    return this.formatUserResponse(
      user,
      user.organization.primaryAdminId === user.id,
      selectedDepartmentId
    );
  }

  async changePassword(userId: string, data: ChangePasswordDto): Promise<void> {
    const user = await db.user.findUnique({
      where: { id: userId },
    });

    if (!user) {
      throw new AppError('User not found.', 404);
    }

    const isPasswordValid = await bcrypt.compare(data.currentPassword, user.password);
    if (!isPasswordValid) {
      throw new AppError('Invalid current password.', 400);
    }

    const hashedPassword = await bcrypt.hash(data.newPassword, 10);

    await db.user.update({
      where: { id: userId },
      data: {
        password: hashedPassword,
        mustChangePassword: false,
      },
    });
  }
}

export const authService = new AuthService();

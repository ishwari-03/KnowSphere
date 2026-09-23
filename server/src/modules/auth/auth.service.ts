import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { db } from '../../config/db';
import { env } from '../../config/env';
import { AppError } from '../../middleware/error.middleware';
import { RegisterDto, LoginDto, AuthResponse, UserResponse, ChangePasswordDto } from './auth.types';

export class AuthService {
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

      return { organization: org, user: adminUser };
    });

    const token = jwt.sign(
      {
        userId: user.id,
        organizationId: organization.id,
        role: user.role,
        departmentId: null,
      },
      env.JWT_SECRET,
      { expiresIn: '7d' }
    );

    const userResponse: UserResponse = {
      id: user.id,
      email: user.email,
      name: user.name,
      role: user.role,
      organizationId: organization.id,
      organizationName: organization.name,
      departmentId: null,
      departmentName: null,
      mustChangePassword: user.mustChangePassword,
    };

    return { token, user: userResponse };
  }

  async login(data: LoginDto): Promise<AuthResponse> {
    const user = await db.user.findUnique({
      where: { email: data.email },
      include: {
        organization: true,
        department: true,
      },
    });

    if (!user) {
      throw new AppError('Invalid email or password credentials.', 401);
    }

    const isPasswordValid = await bcrypt.compare(data.password, user.password);
    if (!isPasswordValid) {
      throw new AppError('Invalid email or password credentials.', 401);
    }

    const token = jwt.sign(
      {
        userId: user.id,
        organizationId: user.organizationId,
        role: user.role,
        departmentId: user.departmentId,
      },
      env.JWT_SECRET,
      { expiresIn: '7d' }
    );

    const userResponse: UserResponse = {
      id: user.id,
      email: user.email,
      name: user.name,
      role: user.role,
      organizationId: user.organizationId,
      organizationName: user.organization.name,
      departmentId: user.departmentId,
      departmentName: user.department?.name || null,
      mustChangePassword: user.mustChangePassword,
    };

    return { token, user: userResponse };
  }

  async getMe(userId: string): Promise<UserResponse> {
    const user = await db.user.findUnique({
      where: { id: userId },
      include: {
        organization: true,
        department: true,
      },
    });

    if (!user) {
      throw new AppError('User not found.', 404);
    }

    return {
      id: user.id,
      email: user.email,
      name: user.name,
      role: user.role,
      organizationId: user.organizationId,
      organizationName: user.organization.name,
      departmentId: user.departmentId,
      departmentName: user.department?.name || null,
      mustChangePassword: user.mustChangePassword,
    };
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

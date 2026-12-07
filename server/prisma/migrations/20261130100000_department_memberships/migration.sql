DO $$
BEGIN
  CREATE TYPE "DepartmentRole" AS ENUM ('MANAGER', 'EMPLOYEE');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

ALTER TABLE "organizations"
  ADD COLUMN IF NOT EXISTS "primaryAdminId" TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS "organizations_primaryAdminId_key"
  ON "organizations"("primaryAdminId");

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'organizations_primaryAdminId_fkey'
  ) THEN
    ALTER TABLE "organizations"
      ADD CONSTRAINT "organizations_primaryAdminId_fkey"
      FOREIGN KEY ("primaryAdminId") REFERENCES "users"("id")
      ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS "user_departments" (
  "userId" TEXT NOT NULL,
  "departmentId" TEXT NOT NULL,
  "role" "DepartmentRole" NOT NULL DEFAULT 'EMPLOYEE',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "user_departments_pkey" PRIMARY KEY ("userId", "departmentId"),
  CONSTRAINT "user_departments_userId_fkey"
    FOREIGN KEY ("userId") REFERENCES "users"("id")
    ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "user_departments_departmentId_fkey"
    FOREIGN KEY ("departmentId") REFERENCES "departments"("id")
    ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "user_departments_departmentId_role_idx"
  ON "user_departments"("departmentId", "role");

INSERT INTO "user_departments" ("userId", "departmentId", "role", "createdAt", "updatedAt")
SELECT
  u."id",
  u."departmentId",
  CASE
    WHEN u."role"::text = 'MANAGER' OR d."managerId" = u."id"
      THEN 'MANAGER'::"DepartmentRole"
    ELSE 'EMPLOYEE'::"DepartmentRole"
  END,
  CURRENT_TIMESTAMP,
  CURRENT_TIMESTAMP
FROM "users" u
JOIN "departments" d ON d."id" = u."departmentId"
WHERE u."departmentId" IS NOT NULL
  AND u."organizationId" = d."organizationId"
ON CONFLICT ("userId", "departmentId") DO NOTHING;

INSERT INTO "user_departments" ("userId", "departmentId", "role", "createdAt", "updatedAt")
SELECT d."managerId", d."id", 'MANAGER'::"DepartmentRole", CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "departments" d
JOIN "users" u ON u."id" = d."managerId" AND u."organizationId" = d."organizationId"
WHERE d."managerId" IS NOT NULL
ON CONFLICT ("userId", "departmentId")
DO UPDATE SET "role" = 'MANAGER'::"DepartmentRole", "updatedAt" = CURRENT_TIMESTAMP;

UPDATE "organizations" o
SET "primaryAdminId" = (
  SELECT u."id"
  FROM "users" u
  WHERE u."organizationId" = o."id"
    AND u."role"::text = 'ADMIN'
  ORDER BY u."createdAt", u."id"
  LIMIT 1
)
WHERE o."primaryAdminId" IS NULL;

UPDATE "users" u
SET "role" = 'EMPLOYEE'
WHERE u."role"::text = 'ADMIN'
  AND NOT EXISTS (
    SELECT 1
    FROM "organizations" o
    WHERE o."id" = u."organizationId"
      AND o."primaryAdminId" = u."id"
  );

-- Add username to users
ALTER TABLE "users"
ADD COLUMN "username" VARCHAR(50);

-- Create unique index for username
CREATE UNIQUE INDEX "users_username_key"
ON "users"("username");
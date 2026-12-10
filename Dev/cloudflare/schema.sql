CREATE TABLE IF NOT EXISTS "activity_log" (
  "id" TEXT NOT NULL DEFAULT (lower(hex(randomblob(4))) || '-' || lower(hex(randomblob(2))) || '-4' || substr(lower(hex(randomblob(2))), 2) || '-' || substr('89ab', abs(random() % 4) + 1, 1) || substr(lower(hex(randomblob(2))), 2) || '-' || lower(hex(randomblob(6)))),
  "workspace_id" TEXT NOT NULL,
  "user_id" INTEGER NOT NULL,
  "action" TEXT NOT NULL CHECK (length("action") <= 50),
  "entity_type" TEXT CHECK (length("entity_type") <= 50),
  "entity_id" TEXT,
  "old_value" TEXT CHECK (json_valid("old_value") OR "old_value" IS NULL),
  "new_value" TEXT CHECK (json_valid("new_value") OR "new_value" IS NULL),
  "metadata" TEXT DEFAULT '{}' CHECK (json_valid("metadata") OR "metadata" IS NULL),
  "created_at" TEXT DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  CONSTRAINT "activity_log_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "activity_log_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON UPDATE NO ACTION ON DELETE NO ACTION,
  CONSTRAINT "activity_log_workspace_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id") ON UPDATE NO ACTION ON DELETE CASCADE
) STRICT;

CREATE TABLE IF NOT EXISTS "asset_categories" (
  "id" TEXT NOT NULL DEFAULT (lower(hex(randomblob(4))) || '-' || lower(hex(randomblob(2))) || '-4' || substr(lower(hex(randomblob(2))), 2) || '-' || substr('89ab', abs(random() % 4) + 1, 1) || substr(lower(hex(randomblob(2))), 2) || '-' || lower(hex(randomblob(6)))),
  "workspace_id" TEXT NOT NULL,
  "name" TEXT NOT NULL CHECK (length("name") <= 100),
  "icon" TEXT CHECK (length("icon") <= 10),
  "created_at" TEXT DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  CONSTRAINT "asset_categories_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "asset_categories_workspace_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id") ON UPDATE NO ACTION ON DELETE CASCADE
) STRICT;

CREATE TABLE IF NOT EXISTS "assets" (
  "id" TEXT NOT NULL DEFAULT (lower(hex(randomblob(4))) || '-' || lower(hex(randomblob(2))) || '-4' || substr(lower(hex(randomblob(2))), 2) || '-' || substr('89ab', abs(random() % 4) + 1, 1) || substr(lower(hex(randomblob(2))), 2) || '-' || lower(hex(randomblob(6)))),
  "workspace_id" TEXT NOT NULL,
  "asset_code" TEXT NOT NULL CHECK (length("asset_code") <= 50),
  "name" TEXT NOT NULL CHECK (length("name") <= 255),
  "category_id" TEXT,
  "condition" TEXT CHECK (length("condition") <= 50),
  "location" TEXT CHECK (length("location") <= 200),
  "status" TEXT DEFAULT 'available' CHECK (length("status") <= 50),
  "is_available" INTEGER DEFAULT 1 CHECK ("is_available" IN (0, 1)),
  "description" TEXT,
  "purchase_date" TEXT,
  "purchase_price" TEXT,
  "serial_number" TEXT CHECK (length("serial_number") <= 100),
  "image_url" TEXT,
  "maintenance_scheduled" TEXT,
  "maintenance_notes" TEXT,
  "added_by" INTEGER NOT NULL,
  "created_at" TEXT DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  "updated_at" TEXT DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  "source_row_key" TEXT,
  "source_data" TEXT CHECK (json_valid("source_data") OR "source_data" IS NULL),
  CONSTRAINT "assets_added_by_fkey" FOREIGN KEY ("added_by") REFERENCES "users"("id") ON UPDATE NO ACTION ON DELETE NO ACTION,
  CONSTRAINT "assets_asset_code_key" UNIQUE ("asset_code"),
  CONSTRAINT "assets_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "asset_categories"("id") ON UPDATE NO ACTION ON DELETE NO ACTION,
  CONSTRAINT "assets_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "assets_workspace_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id") ON UPDATE NO ACTION ON DELETE CASCADE
) STRICT;

CREATE TABLE IF NOT EXISTS "borrow_requests" (
  "id" TEXT NOT NULL DEFAULT (lower(hex(randomblob(4))) || '-' || lower(hex(randomblob(2))) || '-4' || substr(lower(hex(randomblob(2))), 2) || '-' || substr('89ab', abs(random() % 4) + 1, 1) || substr(lower(hex(randomblob(2))), 2) || '-' || lower(hex(randomblob(6)))),
  "workspace_id" TEXT NOT NULL,
  "asset_id" TEXT NOT NULL,
  "requester_id" INTEGER NOT NULL,
  "department_id" TEXT,
  "requested_at" TEXT DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  "borrow_date" TEXT NOT NULL,
  "due_date" TEXT NOT NULL,
  "returned_at" TEXT,
  "purpose" TEXT,
  "condition_at_borrow" TEXT,
  "approval_status" TEXT DEFAULT 'pending' CHECK (length("approval_status") <= 50),
  "approved_by" INTEGER,
  "approved_at" TEXT,
  "return_condition" TEXT,
  "return_confirmed_by" INTEGER,
  "return_confirmed_at" TEXT,
  "notes" TEXT,
  "created_at" TEXT DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  CONSTRAINT "borrow_requests_approved_by_fkey" FOREIGN KEY ("approved_by") REFERENCES "users"("id") ON UPDATE NO ACTION ON DELETE NO ACTION,
  CONSTRAINT "borrow_requests_asset_id_fkey" FOREIGN KEY ("asset_id") REFERENCES "assets"("id") ON UPDATE NO ACTION ON DELETE CASCADE,
  CONSTRAINT "borrow_requests_department_id_fkey" FOREIGN KEY ("department_id") REFERENCES "departments"("id") ON UPDATE NO ACTION ON DELETE NO ACTION,
  CONSTRAINT "borrow_requests_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "borrow_requests_requester_id_fkey" FOREIGN KEY ("requester_id") REFERENCES "users"("id") ON UPDATE NO ACTION ON DELETE NO ACTION,
  CONSTRAINT "borrow_requests_return_confirmed_by_fkey" FOREIGN KEY ("return_confirmed_by") REFERENCES "users"("id") ON UPDATE NO ACTION ON DELETE NO ACTION,
  CONSTRAINT "borrow_requests_workspace_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id") ON UPDATE NO ACTION ON DELETE CASCADE
) STRICT;

CREATE TABLE IF NOT EXISTS "campaign_members" (
  "campaign_id" TEXT NOT NULL,
  "user_id" INTEGER NOT NULL,
  "created_at" TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  "workflow_role" TEXT NOT NULL DEFAULT 'pic',
  CONSTRAINT "campaign_members_campaign_id_fkey" FOREIGN KEY ("campaign_id") REFERENCES "campaigns"("id") ON UPDATE NO ACTION ON DELETE CASCADE,
  CONSTRAINT "campaign_members_pkey" PRIMARY KEY ("campaign_id", "user_id"),
  CONSTRAINT "campaign_members_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON UPDATE NO ACTION ON DELETE CASCADE,
  CONSTRAINT "campaign_members_workflow_role_check" CHECK ((workflow_role IN ('pic', 'sub_pic')))
) STRICT;

CREATE TABLE IF NOT EXISTS "campaign_subtasks" (
  "id" TEXT NOT NULL DEFAULT (lower(hex(randomblob(4))) || '-' || lower(hex(randomblob(2))) || '-4' || substr(lower(hex(randomblob(2))), 2) || '-' || substr('89ab', abs(random() % 4) + 1, 1) || substr(lower(hex(randomblob(2))), 2) || '-' || lower(hex(randomblob(6)))),
  "campaign_id" TEXT NOT NULL,
  "title" TEXT NOT NULL,
  "assignee_id" INTEGER,
  "due_date" TEXT,
  "status" TEXT NOT NULL DEFAULT 'todo',
  "created_at" TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  "workflow_phase_id" TEXT,
  "workflow_status" TEXT,
  "start_date" TEXT,
  "updated_at" TEXT,
  "completed_at" TEXT,
  "description" TEXT,
  "priority" TEXT NOT NULL DEFAULT 'medium',
  "custom_fields" TEXT NOT NULL DEFAULT '{}' CHECK (json_valid("custom_fields") OR "custom_fields" IS NULL),
  CONSTRAINT "campaign_subtasks_assignee_id_fkey" FOREIGN KEY ("assignee_id") REFERENCES "users"("id") ON UPDATE NO ACTION ON DELETE SET NULL,
  CONSTRAINT "campaign_subtasks_campaign_id_fkey" FOREIGN KEY ("campaign_id") REFERENCES "campaigns"("id") ON UPDATE NO ACTION ON DELETE CASCADE,
  CONSTRAINT "campaign_subtasks_custom_fields_object" CHECK ((json_type(custom_fields) = 'object')),
  CONSTRAINT "campaign_subtasks_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "campaign_subtasks_priority_valid" CHECK ((priority IN ('low', 'medium', 'high', 'urgent'))),
  CONSTRAINT "campaign_subtasks_workflow_phase_id_fkey" FOREIGN KEY ("workflow_phase_id") REFERENCES "workflow_phases"("id") ON UPDATE NO ACTION ON DELETE RESTRICT,
  CONSTRAINT "campaign_subtasks_workflow_status_check" CHECK ((workflow_status IN ('backlog', 'planned', 'scoping', 'in_progress', 'in_qa', 'completed', 'canceled')))
) STRICT;

CREATE TABLE IF NOT EXISTS "campaigns" (
  "id" TEXT NOT NULL DEFAULT (lower(hex(randomblob(4))) || '-' || lower(hex(randomblob(2))) || '-4' || substr(lower(hex(randomblob(2))), 2) || '-' || substr('89ab', abs(random() % 4) + 1, 1) || substr(lower(hex(randomblob(2))), 2) || '-' || lower(hex(randomblob(6)))),
  "workspace_id" TEXT,
  "name" TEXT NOT NULL,
  "objective" TEXT,
  "start_date" TEXT,
  "end_date" TEXT,
  "budget" TEXT,
  "channels" TEXT NOT NULL DEFAULT '[]' CHECK (json_type("channels") = 'array' OR "channels" IS NULL),
  "lead_id" INTEGER,
  "department_id" TEXT,
  "status" TEXT NOT NULL DEFAULT 'draft',
  "created_by" INTEGER,
  "created_at" TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  CONSTRAINT "campaigns_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON UPDATE NO ACTION ON DELETE SET NULL,
  CONSTRAINT "campaigns_department_id_fkey" FOREIGN KEY ("department_id") REFERENCES "departments"("id") ON UPDATE NO ACTION ON DELETE SET NULL,
  CONSTRAINT "campaigns_lead_id_fkey" FOREIGN KEY ("lead_id") REFERENCES "users"("id") ON UPDATE NO ACTION ON DELETE SET NULL,
  CONSTRAINT "campaigns_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "campaigns_workspace_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id") ON UPDATE NO ACTION ON DELETE CASCADE
) STRICT;

CREATE TABLE IF NOT EXISTS "chat_channels" (
  "id" TEXT NOT NULL DEFAULT (lower(hex(randomblob(4))) || '-' || lower(hex(randomblob(2))) || '-4' || substr(lower(hex(randomblob(2))), 2) || '-' || substr('89ab', abs(random() % 4) + 1, 1) || substr(lower(hex(randomblob(2))), 2) || '-' || lower(hex(randomblob(6)))),
  "name" TEXT NOT NULL,
  "description" TEXT,
  "creator" INTEGER,
  "created_at" TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  "is_private" INTEGER NOT NULL DEFAULT 0 CHECK ("is_private" IN (0, 1)),
  "is_locked" INTEGER NOT NULL DEFAULT 0 CHECK ("is_locked" IN (0, 1)),
  CONSTRAINT "chat_channels_creator_fkey" FOREIGN KEY ("creator") REFERENCES "users"("id") ON UPDATE NO ACTION ON DELETE NO ACTION,
  CONSTRAINT "chat_channels_description_check" CHECK ((length(description) <= 2000)),
  CONSTRAINT "chat_channels_name_check" CHECK (((length(trim(name)) >= 1) AND (length(trim(name)) <= 100))),
  CONSTRAINT "chat_channels_pkey" PRIMARY KEY ("id")
) STRICT;

CREATE TABLE IF NOT EXISTS "chat_messages" (
  "id" TEXT NOT NULL DEFAULT (lower(hex(randomblob(4))) || '-' || lower(hex(randomblob(2))) || '-4' || substr(lower(hex(randomblob(2))), 2) || '-' || substr('89ab', abs(random() % 4) + 1, 1) || substr(lower(hex(randomblob(2))), 2) || '-' || lower(hex(randomblob(6)))),
  "channel_id" TEXT,
  "recipient_id" INTEGER,
  "author_id" INTEGER NOT NULL,
  "publish_at" TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  "item" TEXT NOT NULL CHECK (json_valid("item") OR "item" IS NULL),
  CONSTRAINT "chat_messages_author_id_fkey" FOREIGN KEY ("author_id") REFERENCES "users"("id") ON UPDATE NO ACTION ON DELETE NO ACTION,
  CONSTRAINT "chat_messages_channel_id_fkey" FOREIGN KEY ("channel_id") REFERENCES "chat_channels"("id") ON UPDATE NO ACTION ON DELETE CASCADE,
  CONSTRAINT "chat_messages_check" CHECK ((((channel_id IS NOT NULL) + (recipient_id IS NOT NULL)) = 1)),
  CONSTRAINT "chat_messages_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "chat_messages_recipient_id_fkey" FOREIGN KEY ("recipient_id") REFERENCES "users"("id") ON UPDATE NO ACTION ON DELETE NO ACTION
) STRICT;

CREATE TABLE IF NOT EXISTS "columns" (
  "id" TEXT NOT NULL DEFAULT (lower(hex(randomblob(4))) || '-' || lower(hex(randomblob(2))) || '-4' || substr(lower(hex(randomblob(2))), 2) || '-' || substr('89ab', abs(random() % 4) + 1, 1) || substr(lower(hex(randomblob(2))), 2) || '-' || lower(hex(randomblob(6)))),
  "workspace_id" TEXT NOT NULL,
  "name" TEXT NOT NULL CHECK (length("name") <= 100),
  "color" TEXT CHECK (length("color") <= 20),
  "position" INTEGER NOT NULL,
  "is_default" INTEGER DEFAULT 0 CHECK ("is_default" IN (0, 1)),
  CONSTRAINT "columns_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "columns_workspace_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id") ON UPDATE NO ACTION ON DELETE CASCADE,
  CONSTRAINT "columns_workspace_id_name_key" UNIQUE ("workspace_id", "name")
) STRICT;

CREATE TABLE IF NOT EXISTS "comments" (
  "id" TEXT NOT NULL DEFAULT (lower(hex(randomblob(4))) || '-' || lower(hex(randomblob(2))) || '-4' || substr(lower(hex(randomblob(2))), 2) || '-' || substr('89ab', abs(random() % 4) + 1, 1) || substr(lower(hex(randomblob(2))), 2) || '-' || lower(hex(randomblob(6)))),
  "task_id" TEXT NOT NULL,
  "author_id" INTEGER NOT NULL,
  "body" TEXT NOT NULL,
  "mentions" TEXT DEFAULT '[]' CHECK (json_type("mentions") = 'array' OR "mentions" IS NULL),
  "is_edited" INTEGER DEFAULT 0 CHECK ("is_edited" IN (0, 1)),
  "created_at" TEXT DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  "updated_at" TEXT DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  CONSTRAINT "comments_author_id_fkey" FOREIGN KEY ("author_id") REFERENCES "users"("id") ON UPDATE NO ACTION ON DELETE NO ACTION,
  CONSTRAINT "comments_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "comments_task_id_fkey" FOREIGN KEY ("task_id") REFERENCES "tasks"("id") ON UPDATE NO ACTION ON DELETE CASCADE
) STRICT;

CREATE TABLE IF NOT EXISTS "dashboard_push_config" (
  "id" INTEGER NOT NULL DEFAULT 1 CHECK ("id" IN (0, 1)),
  "public_key" TEXT NOT NULL,
  "private_key" TEXT NOT NULL,
  "webhook_secret" TEXT NOT NULL,
  "worker_url" TEXT NOT NULL,
  "subject" TEXT NOT NULL,
  "allowed_origins" TEXT NOT NULL CHECK (json_type("allowed_origins") = 'array' OR "allowed_origins" IS NULL),
  "enabled" INTEGER NOT NULL DEFAULT 0 CHECK ("enabled" IN (0, 1)),
  CONSTRAINT "dashboard_push_config_id_check" CHECK (id),
  CONSTRAINT "dashboard_push_config_pkey" PRIMARY KEY ("id")
) STRICT;

CREATE TABLE IF NOT EXISTS "departments" (
  "id" TEXT NOT NULL DEFAULT (lower(hex(randomblob(4))) || '-' || lower(hex(randomblob(2))) || '-4' || substr(lower(hex(randomblob(2))), 2) || '-' || substr('89ab', abs(random() % 4) + 1, 1) || substr(lower(hex(randomblob(2))), 2) || '-' || lower(hex(randomblob(6)))),
  "workspace_id" TEXT NOT NULL,
  "name" TEXT NOT NULL CHECK (length("name") <= 100),
  "code" TEXT CHECK (length("code") <= 20),
  "head_id" INTEGER,
  "created_at" TEXT DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  CONSTRAINT "departments_head_id_fkey" FOREIGN KEY ("head_id") REFERENCES "users"("id") ON UPDATE NO ACTION ON DELETE NO ACTION,
  CONSTRAINT "departments_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "departments_workspace_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id") ON UPDATE NO ACTION ON DELETE CASCADE
) STRICT;

CREATE TABLE IF NOT EXISTS "notifications" (
  "id" TEXT NOT NULL DEFAULT (lower(hex(randomblob(4))) || '-' || lower(hex(randomblob(2))) || '-4' || substr(lower(hex(randomblob(2))), 2) || '-' || substr('89ab', abs(random() % 4) + 1, 1) || substr(lower(hex(randomblob(2))), 2) || '-' || lower(hex(randomblob(6)))),
  "user_id" INTEGER NOT NULL,
  "type" TEXT NOT NULL CHECK (length("type") <= 50),
  "entity_type" TEXT CHECK (length("entity_type") <= 50),
  "entity_id" TEXT,
  "message" TEXT NOT NULL,
  "metadata" TEXT DEFAULT '{}' CHECK (json_valid("metadata") OR "metadata" IS NULL),
  "is_read" INTEGER DEFAULT 0 CHECK ("is_read" IN (0, 1)),
  "read_at" TEXT,
  "created_at" TEXT DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  CONSTRAINT "notifications_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "notifications_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON UPDATE NO ACTION ON DELETE CASCADE
) STRICT;

CREATE TABLE IF NOT EXISTS "project_comments" (
  "id" TEXT NOT NULL DEFAULT (lower(hex(randomblob(4))) || '-' || lower(hex(randomblob(2))) || '-4' || substr(lower(hex(randomblob(2))), 2) || '-' || substr('89ab', abs(random() % 4) + 1, 1) || substr(lower(hex(randomblob(2))), 2) || '-' || lower(hex(randomblob(6)))),
  "project_id" TEXT NOT NULL,
  "author_id" INTEGER,
  "body" TEXT NOT NULL,
  "created_at" TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  "edited_at" TEXT,
  CONSTRAINT "project_comments_author_id_fkey" FOREIGN KEY ("author_id") REFERENCES "users"("id") ON UPDATE NO ACTION ON DELETE SET NULL,
  CONSTRAINT "project_comments_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "project_comments_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON UPDATE NO ACTION ON DELETE CASCADE
) STRICT;

CREATE TABLE IF NOT EXISTS "project_members" (
  "project_id" TEXT NOT NULL,
  "user_id" INTEGER NOT NULL,
  "created_at" TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  "workflow_role" TEXT NOT NULL DEFAULT 'pic',
  CONSTRAINT "project_members_pkey" PRIMARY KEY ("project_id", "user_id"),
  CONSTRAINT "project_members_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON UPDATE NO ACTION ON DELETE CASCADE,
  CONSTRAINT "project_members_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON UPDATE NO ACTION ON DELETE CASCADE,
  CONSTRAINT "project_members_workflow_role_check" CHECK ((workflow_role IN ('pic', 'sub_pic')))
) STRICT;

CREATE TABLE IF NOT EXISTS "project_subtasks" (
  "id" TEXT NOT NULL DEFAULT (lower(hex(randomblob(4))) || '-' || lower(hex(randomblob(2))) || '-4' || substr(lower(hex(randomblob(2))), 2) || '-' || substr('89ab', abs(random() % 4) + 1, 1) || substr(lower(hex(randomblob(2))), 2) || '-' || lower(hex(randomblob(6)))),
  "project_id" TEXT NOT NULL,
  "title" TEXT NOT NULL,
  "assignee_id" INTEGER,
  "due_date" TEXT,
  "status" TEXT NOT NULL DEFAULT 'todo',
  "created_at" TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  "workflow_phase_id" TEXT,
  "workflow_status" TEXT,
  "start_date" TEXT,
  "updated_at" TEXT,
  "completed_at" TEXT,
  "description" TEXT,
  "priority" TEXT NOT NULL DEFAULT 'medium',
  "custom_fields" TEXT NOT NULL DEFAULT '{}' CHECK (json_valid("custom_fields") OR "custom_fields" IS NULL),
  CONSTRAINT "project_subtasks_assignee_id_fkey" FOREIGN KEY ("assignee_id") REFERENCES "users"("id") ON UPDATE NO ACTION ON DELETE SET NULL,
  CONSTRAINT "project_subtasks_custom_fields_object" CHECK ((json_type(custom_fields) = 'object')),
  CONSTRAINT "project_subtasks_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "project_subtasks_priority_valid" CHECK ((priority IN ('low', 'medium', 'high', 'urgent'))),
  CONSTRAINT "project_subtasks_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON UPDATE NO ACTION ON DELETE CASCADE,
  CONSTRAINT "project_subtasks_workflow_phase_id_fkey" FOREIGN KEY ("workflow_phase_id") REFERENCES "workflow_phases"("id") ON UPDATE NO ACTION ON DELETE RESTRICT,
  CONSTRAINT "project_subtasks_workflow_status_check" CHECK ((workflow_status IN ('backlog', 'planned', 'scoping', 'in_progress', 'in_qa', 'completed', 'canceled')))
) STRICT;

CREATE TABLE IF NOT EXISTS "projects" (
  "id" TEXT NOT NULL DEFAULT (lower(hex(randomblob(4))) || '-' || lower(hex(randomblob(2))) || '-4' || substr(lower(hex(randomblob(2))), 2) || '-' || substr('89ab', abs(random() % 4) + 1, 1) || substr(lower(hex(randomblob(2))), 2) || '-' || lower(hex(randomblob(6)))),
  "workspace_id" TEXT NOT NULL,
  "name" TEXT NOT NULL CHECK (length("name") <= 200),
  "description" TEXT,
  "status" TEXT DEFAULT 'active' CHECK (length("status") <= 50),
  "start_date" TEXT,
  "due_date" TEXT,
  "created_by" INTEGER NOT NULL,
  "created_at" TEXT DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  "priority" TEXT NOT NULL DEFAULT 'medium',
  "campaign_id" TEXT,
  "department_id" TEXT,
  "assets_url" TEXT,
  CONSTRAINT "projects_campaign_id_fkey" FOREIGN KEY ("campaign_id") REFERENCES "campaigns"("id") ON UPDATE NO ACTION ON DELETE SET NULL,
  CONSTRAINT "projects_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON UPDATE NO ACTION ON DELETE NO ACTION,
  CONSTRAINT "projects_department_id_fkey" FOREIGN KEY ("department_id") REFERENCES "departments"("id") ON UPDATE NO ACTION ON DELETE SET NULL,
  CONSTRAINT "projects_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "projects_workspace_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id") ON UPDATE NO ACTION ON DELETE CASCADE
) STRICT;

CREATE TABLE IF NOT EXISTS "push_deliveries" (
  "id" TEXT NOT NULL DEFAULT (lower(hex(randomblob(4))) || '-' || lower(hex(randomblob(2))) || '-4' || substr(lower(hex(randomblob(2))), 2) || '-' || substr('89ab', abs(random() % 4) + 1, 1) || substr(lower(hex(randomblob(2))), 2) || '-' || lower(hex(randomblob(6)))),
  "notification_id" TEXT NOT NULL,
  "subscription_id" TEXT NOT NULL,
  "state" TEXT NOT NULL DEFAULT 'pending',
  "attempts" INTEGER NOT NULL DEFAULT 0,
  "next_attempt" TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  "lease_until" TEXT,
  "last_status" INTEGER,
  "created_at" TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  "sent_at" TEXT,
  CONSTRAINT "push_deliveries_notification_id_fkey" FOREIGN KEY ("notification_id") REFERENCES "notifications"("id") ON UPDATE NO ACTION ON DELETE CASCADE,
  CONSTRAINT "push_deliveries_notification_id_subscription_id_key" UNIQUE ("notification_id", "subscription_id"),
  CONSTRAINT "push_deliveries_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "push_deliveries_subscription_id_fkey" FOREIGN KEY ("subscription_id") REFERENCES "push_subscriptions"("id") ON UPDATE NO ACTION ON DELETE CASCADE
) STRICT;

CREATE TABLE IF NOT EXISTS "push_subscriptions" (
  "id" TEXT NOT NULL DEFAULT (lower(hex(randomblob(4))) || '-' || lower(hex(randomblob(2))) || '-4' || substr(lower(hex(randomblob(2))), 2) || '-' || substr('89ab', abs(random() % 4) + 1, 1) || substr(lower(hex(randomblob(2))), 2) || '-' || lower(hex(randomblob(6)))),
  "user_id" INTEGER NOT NULL,
  "auth_id" TEXT NOT NULL,
  "session_id" TEXT NOT NULL,
  "endpoint" TEXT NOT NULL,
  "p256dh" TEXT NOT NULL,
  "auth" TEXT NOT NULL,
  "origin" TEXT NOT NULL,
  "created_at" TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  "updated_at" TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  CONSTRAINT "push_subscriptions_endpoint_key" UNIQUE ("endpoint"),
  CONSTRAINT "push_subscriptions_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "push_subscriptions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON UPDATE NO ACTION ON DELETE CASCADE
) STRICT;

CREATE TABLE IF NOT EXISTS "tasks" (
  "id" TEXT NOT NULL DEFAULT (lower(hex(randomblob(4))) || '-' || lower(hex(randomblob(2))) || '-4' || substr(lower(hex(randomblob(2))), 2) || '-' || substr('89ab', abs(random() % 4) + 1, 1) || substr(lower(hex(randomblob(2))), 2) || '-' || lower(hex(randomblob(6)))),
  "workspace_id" TEXT NOT NULL,
  "project_id" TEXT,
  "task_ref" TEXT CHECK (length("task_ref") <= 20),
  "title" TEXT NOT NULL CHECK (length("title") <= 500),
  "description" TEXT,
  "department_id" TEXT,
  "assignee_id" INTEGER,
  "priority" TEXT DEFAULT 'medium' CHECK (length("priority") <= 20),
  "status" TEXT DEFAULT 'todo' CHECK (length("status") <= 50),
  "start_date" TEXT,
  "due_date" TEXT,
  "completed_at" TEXT,
  "attachments_count" INTEGER DEFAULT 0,
  "comments_count" INTEGER DEFAULT 0,
  "column_id" TEXT,
  "position" TEXT DEFAULT 0,
  "created_by" INTEGER NOT NULL,
  "created_at" TEXT DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  "updated_at" TEXT DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  "source_row_key" TEXT,
  "source_data" TEXT CHECK (json_valid("source_data") OR "source_data" IS NULL),
  "campaign_id" TEXT,
  "workflow_phase_id" TEXT,
  "workflow_status" TEXT,
  "custom_fields" TEXT NOT NULL DEFAULT '{}' CHECK (json_valid("custom_fields") OR "custom_fields" IS NULL),
  "parent_task_id" TEXT,
  CONSTRAINT "tasks_assignee_id_fkey" FOREIGN KEY ("assignee_id") REFERENCES "users"("id") ON UPDATE NO ACTION ON DELETE NO ACTION,
  CONSTRAINT "tasks_campaign_id_fkey" FOREIGN KEY ("campaign_id") REFERENCES "campaigns"("id") ON UPDATE NO ACTION ON DELETE SET NULL,
  CONSTRAINT "tasks_column_id_fkey" FOREIGN KEY ("column_id") REFERENCES "columns"("id") ON UPDATE NO ACTION ON DELETE NO ACTION,
  CONSTRAINT "tasks_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON UPDATE NO ACTION ON DELETE NO ACTION,
  CONSTRAINT "tasks_custom_fields_object" CHECK ((json_type(custom_fields) = 'object')),
  CONSTRAINT "tasks_department_id_fkey" FOREIGN KEY ("department_id") REFERENCES "departments"("id") ON UPDATE NO ACTION ON DELETE NO ACTION,
  CONSTRAINT "tasks_parent_not_self" CHECK (((parent_task_id IS NULL) OR (parent_task_id <> id))),
  CONSTRAINT "tasks_parent_task_id_fkey" FOREIGN KEY ("parent_task_id") REFERENCES "tasks"("id") ON UPDATE NO ACTION ON DELETE CASCADE,
  CONSTRAINT "tasks_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "tasks_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON UPDATE NO ACTION ON DELETE SET NULL,
  CONSTRAINT "tasks_workflow_phase_id_fkey" FOREIGN KEY ("workflow_phase_id") REFERENCES "workflow_phases"("id") ON UPDATE NO ACTION ON DELETE RESTRICT,
  CONSTRAINT "tasks_workflow_status_check" CHECK ((workflow_status IN ('backlog', 'planned', 'scoping', 'in_progress', 'in_qa', 'completed', 'canceled'))),
  CONSTRAINT "tasks_workspace_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id") ON UPDATE NO ACTION ON DELETE CASCADE
) STRICT;

CREATE TABLE IF NOT EXISTS "user_preferences" (
  "user_id" INTEGER NOT NULL,
  "email_new_task" INTEGER NOT NULL DEFAULT 1 CHECK ("email_new_task" IN (0, 1)),
  "email_due_task" INTEGER NOT NULL DEFAULT 1 CHECK ("email_due_task" IN (0, 1)),
  "notif_new_borrow" INTEGER NOT NULL DEFAULT 1 CHECK ("notif_new_borrow" IN (0, 1)),
  "notif_borrow_result" INTEGER NOT NULL DEFAULT 1 CHECK ("notif_borrow_result" IN (0, 1)),
  "language" TEXT NOT NULL DEFAULT 'vi' CHECK (length("language") <= 8),
  "timezone" TEXT NOT NULL DEFAULT 'Asia/Ho_Chi_Minh' CHECK (length("timezone") <= 64),
  "updated_at" TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  "ui_state" TEXT NOT NULL DEFAULT '{}' CHECK (json_valid("ui_state") OR "ui_state" IS NULL),
  CONSTRAINT "user_preferences_pkey" PRIMARY KEY ("user_id"),
  CONSTRAINT "user_preferences_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON UPDATE NO ACTION ON DELETE CASCADE
) STRICT;

CREATE TABLE IF NOT EXISTS "users" (
  "id" INTEGER NOT NULL,
  "email" TEXT NOT NULL CHECK (length("email") <= 255),
  "name" TEXT NOT NULL CHECK (length("name") <= 200),
  "avatar_url" TEXT,
  "initials" TEXT CHECK (length("initials") <= 5),
  "role" TEXT DEFAULT 'member' CHECK (length("role") <= 20),
  "department_id" TEXT,
  "is_active" INTEGER DEFAULT 1 CHECK ("is_active" IN (0, 1)),
  "created_at" TEXT DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  "last_sign_in_at" TEXT,
  "auth_id" TEXT,
  "employment_level" TEXT CHECK (length("employment_level") <= 50),
  "job_title" TEXT CHECK (length("job_title") <= 120),
  CONSTRAINT "users_email_key" UNIQUE ("email"),
  CONSTRAINT "users_pkey" PRIMARY KEY ("id")
) STRICT;

CREATE TABLE IF NOT EXISTS "workflow2_completion_records" (
  "id" TEXT NOT NULL DEFAULT (lower(hex(randomblob(4))) || '-' || lower(hex(randomblob(2))) || '-4' || substr(lower(hex(randomblob(2))), 2) || '-' || substr('89ab', abs(random() % 4) + 1, 1) || substr(lower(hex(randomblob(2))), 2) || '-' || lower(hex(randomblob(6)))),
  "workflow_id" TEXT NOT NULL,
  "phase_id" TEXT NOT NULL,
  "decision" TEXT NOT NULL,
  "probability_at_decision" TEXT,
  "progress_at_decision" TEXT NOT NULL,
  "readiness_at_decision" TEXT NOT NULL,
  "decided_by" INTEGER NOT NULL,
  "decided_at" TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  "note" TEXT,
  "version" INTEGER NOT NULL,
  CONSTRAINT "workflow2_completion_records_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "workflow2_completion_records_workflow_id_fkey" FOREIGN KEY ("workflow_id") REFERENCES "workflow2_workflows"("id") ON UPDATE NO ACTION ON DELETE CASCADE
) STRICT;

CREATE TABLE IF NOT EXISTS "workflow2_gates" (
  "phase_id" TEXT NOT NULL,
  "workflow_id" TEXT NOT NULL,
  "status" TEXT NOT NULL,
  "owner_id" INTEGER,
  "checklist" TEXT NOT NULL CHECK (json_valid("checklist") OR "checklist" IS NULL),
  CONSTRAINT "workflow2_gates_phase_id_fkey" FOREIGN KEY ("phase_id") REFERENCES "workflow2_phases"("id") ON UPDATE NO ACTION ON DELETE CASCADE,
  CONSTRAINT "workflow2_gates_pkey" PRIMARY KEY ("phase_id"),
  CONSTRAINT "workflow2_gates_workflow_id_fkey" FOREIGN KEY ("workflow_id") REFERENCES "workflow2_workflows"("id") ON UPDATE NO ACTION ON DELETE CASCADE
) STRICT;

CREATE TABLE IF NOT EXISTS "workflow2_milestones" (
  "id" TEXT NOT NULL,
  "phase_id" TEXT NOT NULL,
  "workflow_id" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "weight" TEXT NOT NULL,
  "data" TEXT NOT NULL CHECK (json_valid("data") OR "data" IS NULL),
  CONSTRAINT "workflow2_milestones_phase_id_fkey" FOREIGN KEY ("phase_id") REFERENCES "workflow2_phases"("id") ON UPDATE NO ACTION ON DELETE CASCADE,
  CONSTRAINT "workflow2_milestones_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "workflow2_milestones_weight_check" CHECK ((CAST(weight AS REAL) > (0))),
  CONSTRAINT "workflow2_milestones_workflow_id_fkey" FOREIGN KEY ("workflow_id") REFERENCES "workflow2_workflows"("id") ON UPDATE NO ACTION ON DELETE CASCADE
) STRICT;

CREATE TABLE IF NOT EXISTS "workflow2_phases" (
  "id" TEXT NOT NULL,
  "workflow_id" TEXT NOT NULL,
  "phase_order" INTEGER NOT NULL,
  "name" TEXT NOT NULL,
  "data" TEXT NOT NULL CHECK (json_valid("data") OR "data" IS NULL),
  CONSTRAINT "workflow2_phases_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "workflow2_phases_workflow_id_fkey" FOREIGN KEY ("workflow_id") REFERENCES "workflow2_workflows"("id") ON UPDATE NO ACTION ON DELETE CASCADE
) STRICT;

CREATE TABLE IF NOT EXISTS "workflow2_workflows" (
  "id" TEXT NOT NULL DEFAULT (lower(hex(randomblob(4))) || '-' || lower(hex(randomblob(2))) || '-4' || substr(lower(hex(randomblob(2))), 2) || '-' || substr('89ab', abs(random() % 4) + 1, 1) || substr(lower(hex(randomblob(2))), 2) || '-' || lower(hex(randomblob(6)))),
  "entity_type" TEXT NOT NULL,
  "entity_id" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "workspace_id" TEXT NOT NULL,
  "department_id" TEXT,
  "created_by" INTEGER NOT NULL,
  "version" INTEGER NOT NULL DEFAULT 1,
  "document" TEXT NOT NULL CHECK (json_valid("document") OR "document" IS NULL),
  "created_at" TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  "updated_at" TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  CONSTRAINT "workflow2_workflows_entity_type_check" CHECK ((entity_type IN ('project', 'campaign'))),
  CONSTRAINT "workflow2_workflows_entity_type_entity_id_key" UNIQUE ("entity_type", "entity_id"),
  CONSTRAINT "workflow2_workflows_pkey" PRIMARY KEY ("id")
) STRICT;

CREATE TABLE IF NOT EXISTS "workflow_phase_members" (
  "phase_id" TEXT NOT NULL,
  "user_id" INTEGER NOT NULL,
  "role" TEXT NOT NULL,
  CONSTRAINT "workflow_phase_members_phase_id_fkey" FOREIGN KEY ("phase_id") REFERENCES "workflow_phases"("id") ON UPDATE NO ACTION ON DELETE CASCADE,
  CONSTRAINT "workflow_phase_members_pkey" PRIMARY KEY ("phase_id", "user_id"),
  CONSTRAINT "workflow_phase_members_role_check" CHECK ((role IN ('pic', 'sub_pic'))),
  CONSTRAINT "workflow_phase_members_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON UPDATE NO ACTION ON DELETE NO ACTION
) STRICT;

CREATE TABLE IF NOT EXISTS "workflow_phases" (
  "id" TEXT NOT NULL DEFAULT (lower(hex(randomblob(4))) || '-' || lower(hex(randomblob(2))) || '-4' || substr(lower(hex(randomblob(2))), 2) || '-' || substr('89ab', abs(random() % 4) + 1, 1) || substr(lower(hex(randomblob(2))), 2) || '-' || lower(hex(randomblob(6)))),
  "workflow_id" TEXT NOT NULL,
  "position" INTEGER NOT NULL,
  "title" TEXT NOT NULL,
  "start_date" TEXT,
  "due_date" TEXT,
  "status" TEXT NOT NULL DEFAULT 'todo',
  "opportunity" TEXT,
  "opportunity_note" TEXT,
  "version" INTEGER NOT NULL DEFAULT 1,
  "created_by" INTEGER NOT NULL,
  "updated_at" TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  "description" TEXT NOT NULL DEFAULT '',
  "gate_criteria" TEXT NOT NULL DEFAULT '[]' CHECK (json_valid("gate_criteria") OR "gate_criteria" IS NULL),
  CONSTRAINT "workflow_phases_check" CHECK (((start_date IS NULL) OR (due_date IS NULL) OR (due_date >= start_date))),
  CONSTRAINT "workflow_phases_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON UPDATE NO ACTION ON DELETE NO ACTION,
  CONSTRAINT "workflow_phases_opportunity_check" CHECK (((CAST(opportunity AS REAL) >= (0)) AND (CAST(opportunity AS REAL) <= (100)))),
  CONSTRAINT "workflow_phases_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "workflow_phases_status_check" CHECK ((status IN ('todo', 'in_progress', 'in_review', 'completed', 'on_hold', 'cancelled'))),
  CONSTRAINT "workflow_phases_title_check" CHECK ((length(trim(title)) > 0)),
  CONSTRAINT "workflow_phases_workflow_id_fkey" FOREIGN KEY ("workflow_id") REFERENCES "workflow_tracks"("id") ON UPDATE NO ACTION ON DELETE CASCADE,
  CONSTRAINT "workflow_phases_workflow_id_position_key" UNIQUE ("workflow_id", "position")
) STRICT;

CREATE TABLE IF NOT EXISTS "workflow_tracks" (
  "id" TEXT NOT NULL DEFAULT (lower(hex(randomblob(4))) || '-' || lower(hex(randomblob(2))) || '-4' || substr(lower(hex(randomblob(2))), 2) || '-' || substr('89ab', abs(random() % 4) + 1, 1) || substr(lower(hex(randomblob(2))), 2) || '-' || lower(hex(randomblob(6)))),
  "entity_type" TEXT NOT NULL,
  "entity_id" TEXT NOT NULL,
  "created_at" TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  CONSTRAINT "workflow_tracks_entity_type_check" CHECK ((entity_type IN ('project', 'campaign'))),
  CONSTRAINT "workflow_tracks_entity_type_entity_id_key" UNIQUE ("entity_type", "entity_id"),
  CONSTRAINT "workflow_tracks_pkey" PRIMARY KEY ("id")
) STRICT;

CREATE TABLE IF NOT EXISTS "workspace_members" (
  "workspace_id" TEXT NOT NULL,
  "user_id" INTEGER NOT NULL,
  "role" TEXT NOT NULL DEFAULT 'member' CHECK (length("role") <= 20),
  "joined_at" TEXT DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  CONSTRAINT "workspace_members_pkey" PRIMARY KEY ("workspace_id", "user_id"),
  CONSTRAINT "workspace_members_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON UPDATE NO ACTION ON DELETE CASCADE,
  CONSTRAINT "workspace_members_workspace_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id") ON UPDATE NO ACTION ON DELETE CASCADE
) STRICT;

CREATE TABLE IF NOT EXISTS "workspaces" (
  "id" TEXT NOT NULL DEFAULT (lower(hex(randomblob(4))) || '-' || lower(hex(randomblob(2))) || '-4' || substr(lower(hex(randomblob(2))), 2) || '-' || substr('89ab', abs(random() % 4) + 1, 1) || substr(lower(hex(randomblob(2))), 2) || '-' || lower(hex(randomblob(6)))),
  "name" TEXT NOT NULL CHECK (length("name") <= 100),
  "slug" TEXT NOT NULL CHECK (length("slug") <= 50),
  "logo_url" TEXT,
  "tagline" TEXT,
  "owner_id" INTEGER NOT NULL,
  "created_at" TEXT DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  CONSTRAINT "workspaces_owner_id_fkey" FOREIGN KEY ("owner_id") REFERENCES "users"("id") ON UPDATE NO ACTION ON DELETE NO ACTION,
  CONSTRAINT "workspaces_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "workspaces_slug_key" UNIQUE ("slug")
) STRICT;

CREATE INDEX IF NOT EXISTS "activity_entity_action_date" ON "activity_log" (entity_type, entity_id, action, created_at DESC);

CREATE INDEX IF NOT EXISTS "activity_log_task_comments_lookup" ON "activity_log" (entity_type, entity_id, created_at, id) WHERE ((action = 'comment') AND (entity_type IN ('project_subtask', 'campaign_subtask')));

CREATE INDEX IF NOT EXISTS "activity_log_weekly_tracking" ON "activity_log" (user_id, entity_type, entity_id, ((metadata ->> 'week_start')), ((metadata ->> 'week_end'))) WHERE (action = 'weekly_report');

CREATE UNIQUE INDEX IF NOT EXISTS "assets_source_row_key_unique" ON "assets" (source_row_key) WHERE (source_row_key IS NOT NULL);

CREATE INDEX IF NOT EXISTS "idx_assets_availability" ON "assets" (is_available);

CREATE INDEX IF NOT EXISTS "idx_assets_category" ON "assets" (category_id);

CREATE INDEX IF NOT EXISTS "idx_assets_code" ON "assets" (asset_code);

CREATE INDEX IF NOT EXISTS "idx_assets_status" ON "assets" (status);

CREATE INDEX IF NOT EXISTS "idx_borrow_active" ON "borrow_requests" (asset_id) WHERE ((returned_at IS NULL) AND (approval_status = 'approved'));

CREATE INDEX IF NOT EXISTS "idx_borrow_asset" ON "borrow_requests" (asset_id);

CREATE INDEX IF NOT EXISTS "idx_borrow_pending" ON "borrow_requests" (approval_status) WHERE (approval_status = 'pending');

CREATE INDEX IF NOT EXISTS "idx_borrow_requester" ON "borrow_requests" (requester_id);

CREATE INDEX IF NOT EXISTS "campaign_subtasks_workflow_phase" ON "campaign_subtasks" (workflow_phase_id);

CREATE UNIQUE INDEX IF NOT EXISTS "chat_channel_name" ON "chat_channels" (lower(name));

CREATE INDEX IF NOT EXISTS "chat_channel_feed" ON "chat_messages" (channel_id, publish_at DESC);

CREATE INDEX IF NOT EXISTS "chat_dm_received" ON "chat_messages" (recipient_id, publish_at DESC) WHERE (recipient_id IS NOT NULL);

CREATE INDEX IF NOT EXISTS "chat_dm_sent" ON "chat_messages" (author_id, publish_at DESC) WHERE (recipient_id IS NOT NULL);

CREATE INDEX IF NOT EXISTS "chat_channel_recent" ON "chat_messages" (publish_at DESC, id DESC) WHERE (channel_id IS NOT NULL);

CREATE INDEX IF NOT EXISTS "comments_task_date" ON "comments" (task_id, created_at DESC);

CREATE UNIQUE INDEX IF NOT EXISTS "notifications_event_recipient" ON "notifications" (user_id, ((metadata ->> 'event_key'))) WHERE ((metadata ->> 'origin') = 'dashboard:v2');

CREATE INDEX IF NOT EXISTS "notifications_recipient_date" ON "notifications" (user_id, created_at DESC, id);

CREATE INDEX IF NOT EXISTS "notifications_recipient_unread_date" ON "notifications" (user_id, is_read, created_at DESC);

CREATE UNIQUE INDEX IF NOT EXISTS "notifications_operation_recipient" ON "notifications" (user_id, ((metadata ->> 'operation_key'))) WHERE ((metadata ->> 'operation_key') IS NOT NULL);

CREATE INDEX IF NOT EXISTS "project_subtasks_workflow_phase" ON "project_subtasks" (workflow_phase_id);

CREATE INDEX IF NOT EXISTS "push_delivery_pending" ON "push_deliveries" (next_attempt) WHERE (state IN ('pending', 'sending'));

CREATE INDEX IF NOT EXISTS "push_subscription_recipient" ON "push_subscriptions" (user_id);

CREATE INDEX IF NOT EXISTS "idx_tasks_assignee" ON "tasks" (assignee_id) WHERE (status <> 'done');

CREATE INDEX IF NOT EXISTS "idx_tasks_department" ON "tasks" (department_id);

CREATE INDEX IF NOT EXISTS "idx_tasks_due_date" ON "tasks" (due_date) WHERE (due_date IS NOT NULL);

CREATE INDEX IF NOT EXISTS "idx_tasks_project" ON "tasks" (project_id);

CREATE INDEX IF NOT EXISTS "idx_tasks_status" ON "tasks" (status) WHERE (status <> 'done');

CREATE UNIQUE INDEX IF NOT EXISTS "tasks_source_row_key_unique" ON "tasks" (source_row_key) WHERE (source_row_key IS NOT NULL);

CREATE INDEX IF NOT EXISTS "tasks_workflow_phase" ON "tasks" (workflow_phase_id);

CREATE INDEX IF NOT EXISTS "tasks_parent_task_id_idx" ON "tasks" (parent_task_id) WHERE (parent_task_id IS NOT NULL);

CREATE UNIQUE INDEX IF NOT EXISTS "dashboard_users_auth_id_unique" ON "users" (auth_id) WHERE (auth_id IS NOT NULL);

CREATE INDEX IF NOT EXISTS "workflow_phase_member_user" ON "workflow_phase_members" (user_id, phase_id);

-- Rows Read optimization indexes (2026-12-09)
CREATE INDEX IF NOT EXISTS "idx_activity_log_created_desc" ON "activity_log" (created_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS "idx_activity_log_type_action_entity_date" ON "activity_log" (entity_type, action, entity_id, created_at DESC);
CREATE INDEX IF NOT EXISTS "idx_activity_log_entity_id_date" ON "activity_log" (entity_id, created_at DESC);
CREATE INDEX IF NOT EXISTS "idx_comments_mentions_nonempty" ON "comments" (task_id) WHERE (mentions IS NOT NULL AND mentions <> '[]');
CREATE INDEX IF NOT EXISTS "idx_project_members_user_role" ON "project_members" (user_id, project_id, workflow_role);
CREATE INDEX IF NOT EXISTS "idx_campaign_members_user_role" ON "campaign_members" (user_id, campaign_id, workflow_role);
CREATE INDEX IF NOT EXISTS "idx_workflow_phase_members_user_role" ON "workflow_phase_members" (user_id, phase_id, role);
CREATE INDEX IF NOT EXISTS "idx_workflow_tracks_entity" ON "workflow_tracks" (entity_type, entity_id);
CREATE INDEX IF NOT EXISTS "idx_workflow_phases_workflow" ON "workflow_phases" (workflow_id, position, id);
CREATE INDEX IF NOT EXISTS "idx_project_subtasks_assignee" ON "project_subtasks" (assignee_id);
CREATE INDEX IF NOT EXISTS "idx_campaign_subtasks_assignee" ON "campaign_subtasks" (assignee_id);
CREATE INDEX IF NOT EXISTS "idx_activity_log_action_type_entity_date" ON "activity_log" ("action", "entity_type", "entity_id", "created_at" DESC, "id" DESC);
CREATE INDEX IF NOT EXISTS "idx_activity_log_subtask_mentions" ON "activity_log" ("action", "entity_type") WHERE "action" = 'comment' AND "entity_type" IN ('project_subtask', 'campaign_subtask');
CREATE INDEX IF NOT EXISTS "idx_comments_mentions_task" ON "comments" ("task_id") WHERE "mentions" IS NOT NULL AND "mentions" <> '[]';
CREATE TABLE IF NOT EXISTS "scope_epoch" ("id" INTEGER PRIMARY KEY CHECK ("id" = 1), "epoch" INTEGER NOT NULL DEFAULT 1) STRICT;
INSERT OR IGNORE INTO "scope_epoch" ("id", "epoch") VALUES (1, 1);
CREATE TABLE IF NOT EXISTS "actor_scope_cache" ("actor_id" INTEGER PRIMARY KEY, "epoch" INTEGER NOT NULL DEFAULT 0, "fingerprint" TEXT NOT NULL, "scope_json" TEXT NOT NULL, "updated_at" TEXT NOT NULL) STRICT;

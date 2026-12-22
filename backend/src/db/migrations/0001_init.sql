CREATE TABLE users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  full_name text NOT NULL,
  email text NOT NULL,
  student_code text,
  role text NOT NULL DEFAULT 'student',
  password_hash text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT users_email_key UNIQUE (email),
  CONSTRAINT users_student_code_key UNIQUE (student_code),
  CONSTRAINT users_role_check CHECK (role IN ('student', 'admin')),
  CONSTRAINT users_full_name_check CHECK (char_length(full_name) BETWEEN 2 AND 80),
  CONSTRAINT users_email_check CHECK (email = lower(email) AND char_length(email) BETWEEN 3 AND 254),
  CONSTRAINT users_student_code_required CHECK (role <> 'student' OR student_code IS NOT NULL),
  CONSTRAINT users_student_code_format_check CHECK (
    student_code IS NULL OR student_code ~ '^[A-Z0-9][A-Z0-9_-]{2,19}$'
  )
);

CREATE TABLE groups (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  owner_id uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT groups_name_check CHECK (char_length(name) BETWEEN 2 AND 60 AND name = btrim(name))
);

CREATE UNIQUE INDEX groups_name_lower_key ON groups (lower(name));
CREATE INDEX groups_owner_id_idx ON groups (owner_id);

CREATE TABLE group_members (
  group_id uuid NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
  student_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  joined_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (group_id, student_id),
  CONSTRAINT group_members_one_group_per_student UNIQUE (student_id)
);

CREATE TABLE assignments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL,
  description text NOT NULL,
  due_date timestamptz NOT NULL,
  onedrive_link text NOT NULL,
  target_type text NOT NULL,
  created_by uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT assignments_title_check CHECK (char_length(title) BETWEEN 3 AND 120),
  CONSTRAINT assignments_description_check CHECK (char_length(description) BETWEEN 1 AND 2000),
  CONSTRAINT assignments_onedrive_link_check CHECK (
    char_length(onedrive_link) BETWEEN 1 AND 2048 AND onedrive_link LIKE 'https://%'
  ),
  CONSTRAINT assignments_target_type_check CHECK (target_type IN ('all', 'groups'))
);

CREATE INDEX assignments_due_date_idx ON assignments (due_date);

CREATE TABLE assignment_groups (
  assignment_id uuid NOT NULL REFERENCES assignments(id) ON DELETE CASCADE,
  group_id uuid NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
  PRIMARY KEY (assignment_id, group_id)
);

CREATE INDEX assignment_groups_group_id_idx ON assignment_groups (group_id);

CREATE TABLE submissions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  assignment_id uuid NOT NULL REFERENCES assignments(id) ON DELETE CASCADE,
  student_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  confirmed_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT submissions_assignment_student_key UNIQUE (assignment_id, student_id)
);

CREATE INDEX submissions_student_id_idx ON submissions (student_id);
CREATE INDEX submissions_confirmed_at_idx ON submissions (confirmed_at DESC);

-- Round 2 restructures the prototype around courses, course-scoped groups and
-- individual/group acknowledgements. Round 1 held only demo data, so those
-- tables are rebuilt and the seed command repopulates the new course dataset.
DROP TABLE IF EXISTS group_acknowledgements;
DROP TABLE IF EXISTS submissions;
DROP TABLE IF EXISTS assignment_groups;
DROP TABLE IF EXISTS assignments;
DROP TABLE IF EXISTS group_members;
DROP TABLE IF EXISTS groups;
DROP TABLE IF EXISTS course_enrollments;
DROP TABLE IF EXISTS courses;

ALTER TABLE users DROP CONSTRAINT IF EXISTS users_role_check;
UPDATE users SET role = 'professor' WHERE role = 'admin';
ALTER TABLE users
  ADD CONSTRAINT users_role_check CHECK (role IN ('student', 'professor'));

CREATE TABLE courses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL,
  title text NOT NULL,
  description text NOT NULL DEFAULT '',
  professor_id uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT courses_code_key UNIQUE (code),
  CONSTRAINT courses_code_check CHECK (code = upper(code) AND code ~ '^[A-Z0-9][A-Z0-9-]{1,11}$'),
  CONSTRAINT courses_title_check CHECK (char_length(title) BETWEEN 3 AND 120),
  CONSTRAINT courses_description_check CHECK (char_length(description) <= 1000),
  CONSTRAINT courses_id_course_key UNIQUE (id)
);

CREATE INDEX courses_professor_id_idx ON courses (professor_id);

CREATE TABLE course_enrollments (
  course_id uuid NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  student_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  enrolled_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (course_id, student_id)
);

CREATE INDEX course_enrollments_student_id_idx ON course_enrollments (student_id);

CREATE TABLE groups (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  course_id uuid NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  name text NOT NULL,
  leader_id uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT groups_name_check CHECK (
    char_length(name) BETWEEN 2 AND 60 AND name = btrim(name)
  ),
  CONSTRAINT groups_id_course_key UNIQUE (id, course_id)
);

CREATE UNIQUE INDEX groups_course_name_lower_key ON groups (course_id, lower(name));
CREATE INDEX groups_course_id_idx ON groups (course_id);
CREATE INDEX groups_leader_id_idx ON groups (leader_id);

CREATE TABLE group_members (
  group_id uuid NOT NULL,
  course_id uuid NOT NULL,
  student_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  joined_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (group_id, student_id),
  CONSTRAINT group_members_one_group_per_course UNIQUE (course_id, student_id),
  CONSTRAINT group_members_group_course_fk
    FOREIGN KEY (group_id, course_id) REFERENCES groups(id, course_id) ON DELETE CASCADE
);

CREATE INDEX group_members_student_id_idx ON group_members (student_id);

CREATE TABLE assignments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  course_id uuid NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  title text NOT NULL,
  description text NOT NULL,
  due_date timestamptz NOT NULL,
  onedrive_link text NOT NULL,
  submission_type text NOT NULL,
  created_by uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT assignments_title_check CHECK (char_length(title) BETWEEN 3 AND 120),
  CONSTRAINT assignments_description_check CHECK (char_length(description) BETWEEN 1 AND 2000),
  CONSTRAINT assignments_onedrive_link_check CHECK (
    char_length(onedrive_link) BETWEEN 1 AND 2048 AND onedrive_link LIKE 'https://%'
  ),
  CONSTRAINT assignments_submission_type_check
    CHECK (submission_type IN ('individual', 'group')),
  CONSTRAINT assignments_id_course_key UNIQUE (id, course_id)
);

CREATE INDEX assignments_course_id_idx ON assignments (course_id);
CREATE INDEX assignments_due_date_idx ON assignments (due_date);

CREATE TABLE submissions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  assignment_id uuid NOT NULL REFERENCES assignments(id) ON DELETE CASCADE,
  student_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  confirmed_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT submissions_assignment_student_key UNIQUE (assignment_id, student_id)
);

CREATE INDEX submissions_student_id_idx ON submissions (student_id);
CREATE INDEX submissions_confirmed_at_idx ON submissions (confirmed_at DESC);

CREATE TABLE group_acknowledgements (
  assignment_id uuid NOT NULL,
  group_id uuid NOT NULL,
  course_id uuid NOT NULL,
  acknowledged_by uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  acknowledged_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (assignment_id, group_id),
  CONSTRAINT group_ack_assignment_course_fk
    FOREIGN KEY (assignment_id, course_id) REFERENCES assignments(id, course_id) ON DELETE CASCADE,
  CONSTRAINT group_ack_group_course_fk
    FOREIGN KEY (group_id, course_id) REFERENCES groups(id, course_id) ON DELETE CASCADE
);

CREATE INDEX group_acknowledgements_group_id_idx ON group_acknowledgements (group_id);
CREATE INDEX group_acknowledgements_acknowledged_by_idx
  ON group_acknowledgements (acknowledged_by);

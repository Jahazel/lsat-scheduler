UPDATE students
SET created_at = first_snapshot.approved_at
FROM (
  SELECT student_id, min(approved_at) AS approved_at FROM analytics_snapshots GROUP BY student_id
) AS first_snapshot
WHERE first_snapshot.student_id = students.id AND first_snapshot.approved_at < students.created_at;

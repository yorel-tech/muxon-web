import { TasksPage } from "@/components/tasks/tasks-page";

export default function SystemTasksPage() {
  return (
    <TasksPage
      endpoint="/api/v1/jobs"
      description="Work that Muxon runs in the background, across the platform and all tenants."
    />
  );
}

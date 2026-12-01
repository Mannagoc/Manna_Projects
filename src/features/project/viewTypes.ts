/**
 * Props every project/everything view receives from `ViewHost`. Views never
 * fetch the task list themselves; they apply `useViewState(scope)` +
 * domain/views to `tasks`.
 */
import type { Project, Task } from '@/domain/types'

export interface ViewProps {
  /** 'everything' or the project name — the `useViewState` scope. */
  scope: string
  tasks: Task[]
  /** The project when the view is scoped to one (null for Everything). */
  project: Project | null
  /** All projects (for the Project column / grouping in Everything). */
  projects?: Project[]
  isLoading: boolean
  error: unknown
  onOpenTask: (name: string) => void
  refetch?: () => void
}

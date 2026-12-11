export type RuleScope = 'global' | 'courses' | 'landings' | 'followups' | 'tasks';

export type TriggerType =
  | 'inactivity'
  | 'course_completion'
  | 'module_completion'
  | 'course_enrollment'
  | 'specific_date'
  | 'birthday'
  | 'landing_registration'
  | 'landing_abandonment'
  | 'task_assigned'
  | 'task_completed'
  | 'session_scheduled'
  | 'session_closed';

export type ActionType = 'dynamic_message' | 'fixed_template' | 'tag' | 'email';

export interface RuleTriggerConfig {
  targetId?: string;
  moduleId?: string;
  inactivityDays?: number;
  days?: number; // alias legacy
  executionTime?: string;
  frequency?: 'daily' | 'hourly';
  specificDateIso?: string;
  abandonmentHours?: number;
}

export interface RuleTrigger {
  type: TriggerType;
  config?: RuleTriggerConfig;
}

export interface RuleChannels {
  whatsapp: boolean;
  email: boolean;
}

export interface RuleAction {
  id: string;
  type: ActionType;
  config: any; // Prompt (dynamic_message), texto/URL (fixed_template/email), o nombre del tag (tag)
}

export interface AutomationRule {
  id?: string;
  name: string;
  description?: string;
  scope: RuleScope;
  targetId?: string;
  trigger: RuleTrigger;
  channels: RuleChannels;
  actions: RuleAction[];
  isActive: boolean;
  tutorId: string;
  createdAt: number;
  updatedAt: number;
}

export interface AutomationLog {
  id?: string;
  ruleId: string;
  ruleName?: string;
  tutorId: string;
  studentId: string;
  studentName: string;
  actionType: ActionType;
  channel: string;
  status: 'success' | 'failed';
  summary: string;
  error?: string;
  dedupeKey?: string;
  timestamp: number;
}

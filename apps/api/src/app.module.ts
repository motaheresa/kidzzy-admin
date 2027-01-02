import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { ScheduleModule } from '@nestjs/schedule';
import { validateEnv } from './common/config/env.validation';
import { AuthModule } from './modules/auth/auth.module';
import { AttendanceModule } from './modules/attendance/attendance.module';
import { CyclesModule } from './modules/cycles/cycles.module';
import { DashboardModule } from './modules/dashboard/dashboard.module';
import { AcademySettingsModule } from './modules/academies/academy-settings.module';
import { EvaluationsModule } from './modules/evaluations/evaluations.module';
import { AnnouncementsModule } from './modules/announcements/announcements.module';
import { SessionReportsModule } from './modules/session-reports/session-reports.module';
import { EnrollmentsModule } from './modules/enrollments/enrollments.module';
import { GroupsModule } from './modules/groups/groups.module';
import { HealthModule } from './modules/health/health.module';
import { InstructorsModule } from './modules/instructors/instructors.module';
import { MaterialLinksModule } from './modules/material-links/material-links.module';
import { SessionEvaluationsModule } from './modules/session-evaluations/session-evaluations.module';
import { NotificationsModule } from './modules/notifications/notifications.module';
import { PaymentsModule } from './modules/payments/payments.module';
import { SessionsModule } from './modules/sessions/sessions.module';
import { StudentsModule } from './modules/students/students.module';
import { PrismaModule } from './modules/prisma/prisma.module';
import { ReminderRulesModule } from './modules/reminder-rules/reminder-rules.module';
import { ReportsModule } from './modules/reports/reports.module';
import { TenancyModule } from './modules/tenancy/tenancy.module';

@Module({
  imports: [
    // validateEnv runs once, before anything starts: a bad variable stops the API at startup.
    ConfigModule.forRoot({ isGlobal: true, validate: validateEnv }),
    // @Cron jobs (ADR-0007): the daily session generation runs inside the API process.
    ScheduleModule.forRoot(),
    TenancyModule,
    PrismaModule,
    AuthModule,
    HealthModule,
    InstructorsModule,
    StudentsModule,
    GroupsModule,
    SessionsModule,
    PaymentsModule,
    NotificationsModule,
    EnrollmentsModule,
    AttendanceModule,
    CyclesModule,
    SessionReportsModule,
    ReminderRulesModule,
    DashboardModule,
    ReportsModule,
    EvaluationsModule,
    AnnouncementsModule,
    MaterialLinksModule,
    SessionEvaluationsModule,
    AcademySettingsModule,
  ],
})
export class AppModule {}

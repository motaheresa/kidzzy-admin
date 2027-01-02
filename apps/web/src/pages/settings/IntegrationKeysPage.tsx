import { PageHeader } from '@/components/ui';
import { IntegrationKeysScreen } from '@/features/integration-keys';

/** /settings/integration-keys: the keys of the nightly task, for the admin (SCRUM-90). */
export function IntegrationKeysPage() {
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="مفاتيح الربط"
        description="المفاتيح اللي المهمة المجدولة بتبعت بيها تقييمات الحصص."
      />
      <IntegrationKeysScreen />
    </div>
  );
}

import { Card, CardContent, PageHeader } from '@/components/ui';
import { ChangePasswordForm, LogoutButton } from '@/features/auth';

/**
 * /change-password: for account.change_password, which only the admin holds (ADR-0018).
 * Composition only.
 */
export function ChangePasswordPage() {
  return (
    <div className="flex max-w-md flex-col gap-6">
      <PageHeader title="تغيير كلمة السر" actions={<LogoutButton />} />
      <Card>
        <CardContent>
          <ChangePasswordForm />
        </CardContent>
      </Card>
    </div>
  );
}

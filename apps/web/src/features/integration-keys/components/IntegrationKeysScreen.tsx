import { useState } from 'react';
import { KeyRoundIcon } from 'lucide-react';
import {
  Alert,
  Badge,
  Button,
  ConfirmDialog,
  EmptyState,
  Skeleton,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui';
import { useSession } from '@/features/auth';
import { formatDateTime } from '@/lib/format';
import { useIntegrationKeys, useRevokeIntegrationKey } from '../hooks/useIntegrationKeys';
import type { IntegrationKey } from '../types';
import { CreateIntegrationKeyButton } from './CreateIntegrationKeyButton';

/**
 * The admin's integration keys (SCRUM-90): name, the visible prefix, when it was last used, and
 * revoke (after a confirmation). The key itself is never listed: it was shown once on create.
 */
export function IntegrationKeysScreen() {
  const keys = useIntegrationKeys();
  const me = useSession();
  const timeZone = me.data?.academy.timezone ?? 'Africa/Cairo';

  return (
    <div className="flex flex-col gap-4">
      <div>
        <CreateIntegrationKeyButton />
      </div>
      {keys.isPending ? (
        <Skeleton className="h-32 w-full" aria-label="جاري التحميل" />
      ) : keys.isError ? (
        <Alert variant="danger">{keys.error.message}</Alert>
      ) : keys.data.length === 0 ? (
        <EmptyState
          icon={<KeyRoundIcon aria-hidden="true" />}
          title="مفيش مفاتيح لسه"
          description="اعمل مفتاح للمهمة المجدولة اللي بتبعت تقييمات الحصص."
        />
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>الاسم</TableHead>
              <TableHead>أوله</TableHead>
              <TableHead>آخر استخدام</TableHead>
              <TableHead>الحالة</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {keys.data.map((key) => (
              <TableRow key={key.id}>
                <TableCell className="font-medium">{key.name}</TableCell>
                <TableCell dir="ltr" className="font-mono text-end">
                  {key.prefix}…
                </TableCell>
                <TableCell className="numeric">
                  {key.lastUsedAt ? formatDateTime(key.lastUsedAt, timeZone) : 'ما اتستخدمش'}
                </TableCell>
                <TableCell>
                  {key.revokedAt ? (
                    <Badge variant="neutral">اتلغى</Badge>
                  ) : (
                    <RevokeButton integrationKey={key} />
                  )}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </div>
  );
}

function RevokeButton({ integrationKey }: { integrationKey: IntegrationKey }) {
  const [open, setOpen] = useState(false);
  const revoke = useRevokeIntegrationKey();
  return (
    <ConfirmDialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) revoke.reset();
      }}
      trigger={
        <Button variant="outline" aria-label={`الغي ${integrationKey.name}`}>
          الغيه
        </Button>
      }
      title={`تلغي ${integrationKey.name}؟`}
      description="المهمة اللي بتستخدمه مش هتقدر تبعت تقييمات تاني. ده مش بيرجع."
      confirmLabel="ايوه، الغيه"
      tone="danger"
      busy={revoke.isPending}
      onConfirm={() => revoke.mutate(integrationKey.id, { onSuccess: () => setOpen(false) })}
    >
      {revoke.isError && <Alert variant="danger">{revoke.error.message}</Alert>}
    </ConfirmDialog>
  );
}

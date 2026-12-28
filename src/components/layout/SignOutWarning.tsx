import { UnsentWorkNotice } from '@/components/common/UnsentWorkNotice';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';

interface SignOutWarningProps {
  /** Empty means there is nothing to warn about. */
  unsent: readonly string[];
  onStay: () => void;
  onSignOut: () => void;
}

/** Asked only after sending was tried and failed. */
export function SignOutWarning({ unsent, onStay, onSignOut }: SignOutWarningProps) {
  return (
    <AlertDialog open={unsent.length > 0} onOpenChange={(open) => !open && onStay()}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Sign out and lose these?</AlertDialogTitle>
          <AlertDialogDescription>
            They could not be sent just now. Nobody else can see them.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <UnsentWorkNotice items={unsent} />
        <AlertDialogFooter>
          <AlertDialogAction variant="outline" onClick={onSignOut}>
            Sign out and delete them
          </AlertDialogAction>
          <AlertDialogCancel variant="default">Stay signed in</AlertDialogCancel>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

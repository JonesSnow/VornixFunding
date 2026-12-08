export function MT5Credentials({ evaluationId }: { evaluationId: string }) {
  return (
    <div data-evaluation={evaluationId} className="max-w-md space-y-2 text-left md:ml-auto">
      <p className="text-sm font-medium text-vornix-text-primary">Account details sent by email</p>
      <p className="text-xs leading-5 text-vornix-text-secondary">
        The assignment email includes your broker, server, login and master password. Keep it private. If it is missing, check Spam and contact Support.
      </p>
    </div>
  );
}

export function Notice(props: { text: string; action?: { label: string; href: string } }) {
  const { text, action } = props;
  return (
    <div class="dashboard__state" data-notice>
      <p>{text}</p>
      {action && (
        <a class="button button--primary" href={action.href}>
          {action.label}
        </a>
      )}
    </div>
  );
}

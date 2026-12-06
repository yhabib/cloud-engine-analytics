export function Notice(props: { text: string; action?: { label: string; href?: string; onClick?: () => void } }) {
  const { text, action } = props;
  return (
    <div class="dashboard__state" data-notice>
      <p>{text}</p>
      {action &&
        (action.href !== undefined ? (
          <a class="button button--primary" href={action.href}>
            {action.label}
          </a>
        ) : (
          <button type="button" class="button button--primary" onClick={action.onClick}>
            {action.label}
          </button>
        ))}
    </div>
  );
}

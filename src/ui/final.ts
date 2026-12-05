export interface FinalCopy {
  title: string;
  byline: string;
  contactsLabel: string;
  email: string;
  upwork: { label: string; href: string };
}

export interface FinalUi {
  /** How far the final screen is shown, 0 hidden … 1 shown; the scroll scene sets it. */
  reveal: (value: number) => void;
  dispose: () => void;
}

/**
 * Final screen over the scene once the bike is whole (BRIEF section 1 item 5): the call to
 * action in the middle of the frame, the author's name, the email and the Upwork button.
 * Hidden until the scroll scene reveals it; its links take clicks and focus only once it is
 * mostly shown (inert below half, as the parts list).
 */
export function createFinalUi(parent: HTMLElement, copy: FinalCopy): FinalUi {
  const root = document.createElement('section');
  root.className = 'final';
  root.setAttribute('aria-labelledby', 'final-title');

  const title = document.createElement('h2');
  title.className = 'final__title';
  title.id = 'final-title';
  title.textContent = copy.title;

  const rule = document.createElement('hr');
  rule.className = 'final__rule';

  const byline = document.createElement('p');
  byline.className = 'final__byline';
  byline.textContent = copy.byline;

  const contacts = document.createElement('address');
  contacts.className = 'final__contacts';
  contacts.setAttribute('aria-label', copy.contactsLabel);

  const email = document.createElement('a');
  email.className = 'final__email';
  email.href = `mailto:${copy.email}`;
  email.textContent = copy.email;

  const upwork = document.createElement('a');
  upwork.className = 'final__button';
  upwork.href = copy.upwork.href;
  upwork.target = '_blank';
  upwork.rel = 'noopener noreferrer';
  upwork.textContent = copy.upwork.label;

  contacts.append(email, upwork);
  root.append(title, rule, byline, contacts);
  parent.appendChild(root);

  let shown = -1;
  const reveal = (amount: number): void => {
    const value = Math.round(amount * 1000) / 1000;
    if (value === shown) {
      return;
    }
    shown = value;
    root.style.setProperty('--reveal', String(value));
    root.style.visibility = value > 0 ? 'visible' : 'hidden';
    root.inert = value < 0.5;
  };
  reveal(0);

  return {
    reveal,
    dispose: () => {
      root.remove();
    },
  };
}

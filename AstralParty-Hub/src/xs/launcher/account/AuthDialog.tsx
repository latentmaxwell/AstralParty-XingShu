import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useTranslation } from '../../../i18n';
import {
  closePlatformAuthModal,
  loginPlatformAccount,
  openPlatformAuthModal,
  platformSessionGeneration,
  refreshPlatformAccount,
  registerPlatformAccount,
  retryPlatformLoginPersistence,
  usePlatformAccount,
} from '../../../shared/platformAccountClient';
import { Choice } from '../controls';
import './account.css';
import { NewModDialog } from './NewModDialog';

type Mode = 'login' | 'register';
type Issue = NonNullable<ReturnType<typeof usePlatformAccount>['persistenceIssue']>;

/** “登录状态没存上”这件事怎么说。三种情况：读不到、清不掉、存不上。 */
export function storageIssueText(issue: Issue, zh: boolean, signedIn: boolean): string {
  if (issue === 'read') {
    return zh
      ? '无法读取这台电脑上保存的登录，之前的登录可能仍然存在。请检查星枢能否写入自己的数据文件夹，然后重新打开或重新登录。'
      : 'The saved sign-ins on this PC could not be read and may still exist. Check that XingShu can write its data folder, then reopen or sign in again.';
  }
  if (issue === 'clear') {
    return zh
      ? '未能确认这台电脑上保存的登录已清除。在共用的电脑上，他人可能仍可登录，请重试。'
      : 'Could not confirm the saved sign-in was removed. On a shared PC someone may still be able to sign in; try again.';
  }
  if (!signedIn) return zh ? '登录状态保存失败，请重试。' : 'The sign-in could not be saved. Try again.';
  return zh ? '登录状态保存失败。本次可正常使用，下次打开星枢时可能需要重新登录。' : 'The sign-in could not be saved. It works for now, but you may need to sign in again next time.';
}

/** 登录状态存取出问题时，右下角的一条提示。账号页里已经有同样的提示时不重复出现。 */
function StorageNotice({ issue, signedIn, zh }: { issue: Issue; signedIn: boolean; zh: boolean }) {
  const [dismissed, setDismissed] = useState(false);
  const [retry, setRetry] = useState<'ready' | 'pending' | 'failed'>('ready');
  const { pathname } = useLocation();
  if (dismissed || (signedIn && pathname === '/platform-account')) return null;
  return (
    <aside className="xs-card xs-acct-storage" role="alert">
      <p>{storageIssueText(issue, zh, signedIn)}</p>
      {retry === 'failed' && <p>{zh ? '重试后仍未成功。' : 'Still did not work.'}</p>}
      <div className="xs-acct-found-actions">
        {issue !== 'read' && (
          <button
            type="button"
            className="xs-btn xs-btn--outline xs-btn--sm"
            disabled={retry === 'pending'}
            onClick={async () => {
              setRetry('pending');
              try {
                await retryPlatformLoginPersistence();
                setRetry('ready');
              } catch {
                setRetry('failed');
              }
            }}
          >
            {retry === 'pending' ? (zh ? '正在重试…' : 'Retrying…') : zh ? '重试' : 'Try again'}
          </button>
        )}
        {signedIn && (
          <Link className="xs-btn xs-btn--quiet xs-btn--sm" to="/platform-account?tab=settings">
            {zh ? '前往星枢账号页' : 'Open the account page'}
          </Link>
        )}
        <button type="button" className="xs-btn xs-btn--quiet xs-btn--sm" onClick={() => setDismissed(true)}>
          {zh ? '知道了' : 'Got it'}
        </button>
      </div>
    </aside>
  );
}

// 登录和注册共用一个框。关掉就清空填过的东西，下次从空白开始。
function AuthForm({ mode, zh }: { mode: Mode; zh: boolean }) {
  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [remember, setRemember] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const nameInput = useRef<HTMLInputElement>(null);
  const register = mode === 'register';

  useEffect(() => {
    setError('');
    nameInput.current?.focus();
  }, [mode]);

  useEffect(() => {
    if (busy) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') closePlatformAuthModal();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [busy]);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    setError('');
    setBusy(true);
    try {
      if (register) {
        await registerPlatformAccount({ username: username.trim(), displayName: displayName.trim() || username.trim(), email: email.trim(), password, rememberLogin: remember });
      } else {
        await loginPlatformAccount({ username: username.trim(), password, rememberLogin: remember });
      }
      setPassword('');
      closePlatformAuthModal();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="xs-dialog-backdrop xs-dialog-backdrop--top"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !busy) closePlatformAuthModal();
      }}
    >
      <form className="xs-card xs-dialog xs-dialog--narrow xs-acct-auth" role="dialog" aria-modal="true" aria-busy={busy} aria-labelledby="xs-acct-auth-title" onSubmit={(event) => void submit(event)}>
        <div className="xs-dialog-text">
          <h2 className="xs-h-page" id="xs-acct-auth-title">
            {register ? (zh ? '注册一个星枢账号。' : 'Create a XingShu account.') : zh ? '登录星枢账号。' : 'Sign in to XingShu.'}
          </h2>
          <p className="xs-muted">
            {zh ? '用于发布模组、评论和收藏的账号，启动器和网页通用。它与游戏账号相互独立。' : 'The account for publishing mods, comments and bookmarks, shared by the launcher and the website. It is separate from your game account.'}
          </p>
        </div>

        <Choice<Mode>
          label={zh ? '登录或注册' : 'Sign in or register'}
          value={mode}
          disabled={busy}
          options={[
            ['login', zh ? '已有账号' : 'I have an account'],
            ['register', zh ? '注册新账号' : 'Create one'],
          ]}
          onChange={(next) => openPlatformAuthModal(next)}
        />

        <div className="xs-acct-fields">
          <label>
            <span>{register ? (zh ? '用户名' : 'Username') : zh ? '用户名或邮箱' : 'Username or email'}</span>
            <input className="xs-input" ref={nameInput} required disabled={busy} autoComplete="username" value={username} onChange={(event) => setUsername(event.target.value)} />
            {register && <small>{zh ? '3 到 24 位，字母、数字、下划线、点或连字符。' : '3–24 characters: letters, digits, underscore, dot or hyphen.'}</small>}
          </label>
          {register && (
            <div className="xs-acct-pair">
              <label>
                <span>{zh ? '显示名称（选填）' : 'Display name (optional)'}</span>
                <input className="xs-input" disabled={busy} maxLength={32} value={displayName} onChange={(event) => setDisplayName(event.target.value)} />
              </label>
              <label>
                <span>{zh ? '邮箱（选填）' : 'Email (optional)'}</span>
                <input className="xs-input" type="email" disabled={busy} autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} />
              </label>
            </div>
          )}
          <label>
            <span>{zh ? '密码' : 'Password'}</span>
            <input
              className="xs-input"
              type="password"
              required
              disabled={busy}
              minLength={8}
              maxLength={128}
              autoComplete={register ? 'new-password' : 'current-password'}
              value={password}
              onChange={(event) => setPassword(event.target.value)}
            />
            {register && <small>{zh ? '至少 8 位。' : 'At least 8 characters.'}</small>}
          </label>
        </div>

        <label className="xs-check">
          <input type="checkbox" checked={remember} disabled={busy} onChange={(event) => setRemember(event.target.checked)} />
          <span>{zh ? '在这台电脑上记住登录。与他人共用的电脑请勿勾选。' : 'Remember the sign-in on this PC. Leave it off on a shared PC.'}</span>
        </label>

        {error && (
          <p className="xs-acct-notice" data-tone="error" role="alert">
            {error}
          </p>
        )}

        <div className="xs-dialog-foot">
          <button type="button" className="xs-btn xs-btn--quiet" disabled={busy} onClick={closePlatformAuthModal}>
            {zh ? '取消' : 'Not now'}
          </button>
          <button type="submit" className="xs-btn xs-btn--primary" disabled={busy}>
            {busy ? (register ? (zh ? '正在注册…' : 'Creating…') : zh ? '正在登录…' : 'Signing in…') : register ? (zh ? '注册并登录' : 'Create and sign in') : zh ? '登录' : 'Sign in'}
          </button>
        </div>
      </form>
    </div>
  );
}

/** 启动器里全局的账号弹层：登录／注册框、“发一个新模组”，和“登录状态没存上”的提示。 */
export function AccountDialogs() {
  const zh = useTranslation().locale === 'zh-CN';
  const { authModalMode, createProjectModalOpen, persistenceIssue, user } = usePlatformAccount();
  useEffect(() => {
    void refreshPlatformAccount();
  }, []);
  if (authModalMode) return <AuthForm mode={authModalMode} zh={zh} />;
  if (createProjectModalOpen && user) return <NewModDialog zh={zh} />;
  if (persistenceIssue) return <StorageNotice key={platformSessionGeneration() + ':' + persistenceIssue} issue={persistenceIssue} signedIn={!!user} zh={zh} />;
  return null;
}

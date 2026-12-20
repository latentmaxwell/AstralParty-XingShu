import { useTranslation } from '../../i18n';
import { PeAndroidModsView } from '../../pages/launcher/PeAndroidModsView';

/** 安卓版模组：面板沿用原来的，单独放一页，从“工具与记录”进来。 */
export function AndroidModsPage() {
  const zh = useTranslation().locale === 'zh-CN';
  return (
    <div style={{ padding: '8px 56px 32px' }}>
      <PeAndroidModsView zh={zh} />
    </div>
  );
}

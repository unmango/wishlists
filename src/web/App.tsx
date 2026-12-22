import { useEffect } from 'react';
import { isTrouble } from './api';
import { rememberAppearance } from './appearance/applyAppearance';
import { OutagePage, ReadOnlyBanner } from './components/Outage';
import { ErrorMessage, Loading, TabBar } from './components/ui';
import { href, useMe, useRoute } from './hooks';
import { Buying } from './screens/Buying';
import { Family } from './screens/Family';
import { MyList } from './screens/MyList';
import { SignIn } from './screens/SignIn';
import { TheirList } from './screens/TheirList';
import { CircleChips, NoCircle, PrototypeSwitcher, useCircles } from './prototype/circleSwitcher';

function App() {
  const { me, error, isLoading } = useMe();
  const route = useRoute();
  const { circles } = useCircles();

  // The server's appearance, or the saved copy's while offline, replaces the one this phone remembered. A lost
  // session forgets it, so the sign-in screen shows the default theme.
  const answered = me !== undefined;
  const themeId = me?.appearance?.themeId;
  const mode = me?.appearance?.mode;
  useEffect(() => {
    if (answered) rememberAppearance(themeId && mode ? { themeId, mode } : null);
  }, [answered, themeId, mode]);

  // Your own list opened by link (someone shared it) shows the owner's view.
  const ownList = route.name === 'list' && me && route.id === me.wishlistId;

  useEffect(() => {
    if (ownList) window.location.replace(href({ name: 'mine' }));
  }, [ownList]);

  if (isLoading) return <Loading />;
  // Without an answer about who's signed in, the app has no screen to show, so a 5xx or network failure means an outage.
  if (error) return isTrouble(error) ? <OutagePage /> : <ErrorMessage error={error} />;
  if (!me) return <SignIn />;
  if (circles.length === 0) return <><NoCircle name={me.displayName} /><PrototypeSwitcher /></>;

  // Wider screens pin the tab bar along the top, so this padding keeps the page below it.
  return (
    <div className='md:pt-12'>
      <CircleChips />
      <ReadOnlyBanner theirs={route.name === 'list' && !ownList} />
      {route.name === 'family' && <Family me={me} />}
      {route.name === 'list' && !ownList && <TheirList key={route.id} id={route.id} me={me} />}
      {route.name === 'mine' && <MyList me={me} />}
      {route.name === 'buying' && <Buying />}
      <TabBar active={route.name} />
      <PrototypeSwitcher />
    </div>
  );
}

export default App;

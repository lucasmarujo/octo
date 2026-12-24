import { useEffect } from 'react';
import { Linking } from 'react-native';

import { connectorState, disconnectAsk, hostOf, needsLogin, statusText, testText, usersOf } from '../../core/connectors';
import type { BotView, ConnectionView } from '../../core/protocol';
import { useSelect, useStore } from '../../core/store';
import type { HereScope } from '../../shell/Here';
import { useHere } from '../../shell/Here';
import { openConfirm } from '../../sheets/Confirm';
import { useTheme } from '../../theme/ThemeContext';
import { Bones } from '../../ui/Bones';
import { Button } from '../../ui/Button';
import { Card, Row } from '../../ui/Card';
import { ConnectorMark } from '../../ui/ConnectorMark';
import { Item, Menu } from '../../ui/Menu';
import { Note, PageScroll, Trouble } from '../../ui/PageScroll';
import { closeSheet, openSheet } from '../../ui/Sheet';
import { Switch } from '../../ui/Switch';
import { toast } from '../../ui/Toast';

const TALL = 68;
const OPEN_FAILED = 'Could not open the login';

function lineOf(connection: ConnectionView, bots: BotView[] | null): string {
  const state = connectorState(connection);
  if (state === 'needsLogin') return 'Needs login again';
  if (state === 'off') return 'Off';
  const users = usersOf(connection.id, bots);
  if (users === null) return statusText(connection);
  return users ? `${users} ${users === 1 ? 'bot uses' : 'bots use'} it` : 'No bot uses it yet';
}

function LoginFoot({ scope, id }: { scope: HereScope; id: string }) {
  const { connectors } = scope;
  const connecting = useSelect(connectors.store, state => state.connecting === id);
  const login = useSelect(connectors.store, state => (state.login?.id === id ? state.login.url : null));
  const still = useSelect(connectors.store, state => needsLogin(state.connections).some(connection => connection.id === id));

  useEffect(() => {
    if (login) Linking.openURL(login).catch(() => toast(OPEN_FAILED, 'warn'));
  }, [login]);

  useEffect(() => {
    if (!still) closeSheet();
  }, [still]);

  return (
    <>
      <Button kind="primary" text={login ? 'Open the login again' : connecting ? 'Asking for the login…' : 'Log in'} disabled={connecting && !login} onPress={() => (login ? Linking.openURL(login).catch(() => toast(OPEN_FAILED, 'warn')) : connectors.connect(id))} />
      <Button
        text="Turn it off"
        onPress={() => {
          connectors.toggle(id, false);
          closeSheet();
        }}
      />
    </>
  );
}

function openLogin(scope: HereScope, connection: ConnectionView): void {
  const users = usersOf(connection.id, scope.bots.store.get().bots);
  const waiting = users ? ` ${users === 1 ? 'One bot is' : `${users} bots are`} waiting for it.` : '';
  openSheet({
    title: `${connection.name} needs login`,
    text: `The old login ran out.${waiting} The login opens in your browser.`,
    foot: <LoginFoot scope={scope} id={connection.id} />,
  });
}

function AppMenu({ scope, connection }: { scope: HereScope; connection: ConnectionView }) {
  const { connectors } = scope;
  const test = useSelect(connectors.store, state => state.tests[connection.id]);
  const on = connectorState(connection) === 'working';
  return (
    <Menu>
      {on ? <Item icon="check" text="Check that it works" detail={test ? testText(test) : null} disabled={test?.state === 'testing'} onPress={() => connectors.test(connection.id)} /> : null}
      <Item
        icon="trash"
        danger
        text="Disconnect"
        detail="Its login is deleted from your computer"
        onPress={() => openConfirm(disconnectAsk(connection), () => connectors.disconnect(connection.id))}
      />
    </Menu>
  );
}

function openApp(scope: HereScope, connection: ConnectionView): void {
  if (connectorState(connection) === 'needsLogin') {
    openLogin(scope, connection);
    return;
  }
  openSheet({ title: connection.name, text: hostOf(connection.url), content: <AppMenu scope={scope} connection={connection} /> });
}

function AppRow({ connection, last }: { connection: ConnectionView; last?: boolean }) {
  const t = useTheme();
  const scope = useHere();
  const bots = useSelect(scope.bots.store, state => state.bots);
  const state = connectorState(connection);
  const line = lineOf(connection, bots);
  const on = state === 'working';
  return (
    <Row
      lead={<ConnectorMark id={connection.id} name={connection.name} />}
      title={connection.name}
      text={line}
      textColor={state === 'needsLogin' ? t.waiting : undefined}
      tall={TALL}
      last={last}
      more={state === 'needsLogin'}
      trail={state === 'needsLogin' ? undefined : <Switch on={on} label={connection.name} flip={() => scope.connectors.toggle(connection.id, !on)} />}
      onPress={() => openApp(scope, connection)}
    />
  );
}

export function Apps() {
  const { connectors, bots } = useHere();
  const { status, connections } = useStore(connectors.store);

  useEffect(() => {
    connectors.open();
    bots.prefetch();
    return () => connectors.close();
  }, [connectors, bots]);

  const waiting = needsLogin(connections);
  const rest = (connections || []).filter(connection => !waiting.includes(connection));
  return (
    <PageScroll title="Connected apps" line="What your bots can use">
      {connections ? (
        <>
          <Card>
            {waiting.map(connection => (
              <AppRow key={connection.id} connection={connection} />
            ))}
          </Card>
          <Card>
            {rest.map(connection => (
              <AppRow key={connection.id} connection={connection} />
            ))}
          </Card>
          {connections.length ? null : <Trouble text="No apps yet." />}
          <Note text="To add a new app, use Octo on your computer." />
        </>
      ) : !connectors.capable() ? (
        <Trouble text="Update Octo on your computer to see this here." />
      ) : status === 'error' ? (
        <Trouble text="Your computer did not answer." retry={() => connectors.retry()} />
      ) : (
        <Bones />
      )}
    </PageScroll>
  );
}

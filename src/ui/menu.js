import { switchView } from '../journal/navigation.js';
import { session } from '../model/session.js';
import { openReader } from '../reader/controls.js';
import { byId } from '../shared/helpers.js';
import { toggleLibrary } from './drawers.js';

export function bindUiMenu() {
  byId('navMenu').onclick = () => byId('navigationDialog').showModal();
  byId('menuLibrary').onclick = () => {
    byId('navigationDialog').close();
    if (session.view !== 'journal') switchView('journal');
    toggleLibrary();
  };
  byId('menuBackup').onclick = () => {
    byId('navigationDialog').close();
    byId('backupDialog').showModal();
  };
  byId('siteOptions').onclick = byId('journalOptions').onclick = () =>
    byId('optionsDialog').showModal();
  byId('optionsBackup').onclick = () => {
    byId('optionsDialog').close();
    byId('backupDialog').showModal();
  };
  byId('headerRead').onclick = openReader;
}

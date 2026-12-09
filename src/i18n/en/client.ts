import type { Dictionary } from '../types';
import nav from './nav';
import layout from './layout';
import common from './common';
import dashboard from './dashboard';
import sessions from './sessions';
import builder from './builder';
import detail from './detail';
import comparer from './comparer';
import rapide from './rapide';
import exercices from './exercices';
import historique from './historique';
import tendance from './tendance';
import progression from './progression';
import records from './records';
import stats from './stats';
import poids from './poids';
import calendrier from './calendrier';
import calculateur from './calculateur';
import timer from './timer';
import settings from './settings';
import { loginClient } from './login';
import command from './command';

const enClient: Dictionary = {
  nav,
  layout,
  common,
  dashboard,
  sessions,
  builder,
  detail,
  comparer,
  rapide,
  exercices,
  historique,
  tendance,
  progression,
  records,
  stats,
  poids,
  calendrier,
  calculateur,
  timer,
  settings,
  login: loginClient as Dictionary['login'],
  ui: {} as Dictionary['ui'],
  command,
};

export default enClient;

// sf_version.js — which version this is. Written by `python tools/set_version.py 1.0.0-rc.1` together with VERSION, SF.NEWS.id and the head of the
// changelog, never by hand (tests/version_test.js). build: day and commit of a public build, put in by the build itself, '' in the source.
(function (root) {
  'use strict';
  const SF = root.SF = root.SF || {};
  SF.VERSION = { number: '1.0.0-rc.1', date: '2026-12-24', stage: 'release candidate', build: '20261224-a59d330' };
  const M = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'], [y, m, d] = SF.VERSION.date.split('-').map(Number);
  SF.VERSION.day = d + ' ' + M[m - 1] + ' ' + y;
  // for the debug panel and a report of a fault: 1.0.0-rc.1 (20261224-abc1234)
  SF.VERSION.full = SF.VERSION.number + (SF.VERSION.build ? ' (' + SF.VERSION.build + ')' : '');
})(typeof window !== 'undefined' ? window : globalThis);

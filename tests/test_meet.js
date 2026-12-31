// Run with: gjs -m tests/test_meet.js
import {MeetSessions, meetingName} from '../src/meetSessions.js';
import System from 'system';

let failed = 0;
function check(what, got, want) {
    if (got !== want) {
        print(`FAIL ${what}: got ${got}, want ${want}`);
        failed++;
    }
}
const name = t => meetingName(t, 'Google-chrome');
const MIN = 60_000;

check('by code', name('Meet - abc-defg-hij - Google Chrome'), 'abc-defg-hij');
check('in a call', name('Meet - Weekly - Ops - Camera and microphone recording - Google Chrome - Me'), 'Weekly - Ops');
check('memory note', name('Meet – Review - High memory usage - 1.1 GB - Google Chrome'), 'Review');
check('home page', name('Google Meet - Google Chrome'), null);
check('loading', name('Meet - Google Chrome'), null);
check('mail about a meet', name('Meet - notes - Gmail - Google Chrome'), 'notes - Gmail');
check('other app', meetingName('Meet - abc-defg-hij', 'org.gnome.Terminal'), null);

let s = new MeetSessions();
check('first open', s.update(1, 'abc-defg-hij', 0), true);
check('same title again', s.update(1, 'abc-defg-hij', 1), false);
check('switch tab', s.update(1, null, MIN), false);
check('switch back', s.update(1, 'abc-defg-hij', 2 * MIN), false);
check('moved to another window', s.update(2, 'abc-defg-hij', 3 * MIN), false);
s.update(1, null, 4 * MIN);
s.update(2, null, 4 * MIN);
check('long meeting stays known', s.update(1, 'abc-defg-hij', 33 * MIN), false);
s.update(1, null, 34 * MIN);
check('next day', s.update(1, 'abc-defg-hij', 24 * 60 * MIN), true);
check('visible for an hour, then a tab switch', s.update(1, null, 25 * 60 * MIN), false);
check('and back', s.update(1, 'abc-defg-hij', 25 * 60 * MIN + 1), false);

s = new MeetSessions();
s.update(1, 'abc-defg-hij', 0);
s.update(1, null, 1000);
check('retitled on joining', s.update(1, 'Product Review', 30_000), false);
s.update(1, null, MIN);
check('a different meeting later', s.update(1, 'xyz-abcd-efg', 10 * MIN), true);

if (failed)
    System.exit(1);
print('ok');

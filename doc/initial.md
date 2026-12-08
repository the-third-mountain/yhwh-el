# Shell actions

On Android and iOS, **bin** lists actions, **sh** types on glass, **𐤔** draws on
glass, and **+** or `#!` opens the action editor. Save a name and commands, and
optionally draw a gesture. Flick from the center dot to run a trained gesture
directly. Tap the dot to start drawing anywhere on the screen.

On desktop, **sh** opens Big Shell. Enter sends the command to the same shell
as the tab's terminal. **bin** opens the executable directory and **+** opens
the action editor. The terminal and file manager use the same working directory.

## Mobile commands

Use newlines or `;` for successive commands and `|` to pass file records or
text. Quote paths with spaces. For example:

```sh
cd 'Field notes'
find | grep mp4 | icon
```

`ls | grep mp4 | list` shows matches in the current folder. `find` searches
below it, showing matches as they arrive. Bare `icon` and `list` switch the
file view. `mv *.mp4 Archive` moves matching files into an existing folder.
Use `help` or `help COMMAND` to see available commands.

The app keeps saved scripts in its own `/bin`, addressed as `~/bin` in shell
commands. Device access still determines which files and folders are available.
Existing aliases and gestures in `/.initialrc` work, and existing scripts
remain editable as text. The app also searches `bin` folders of enabled places.

`chroot FOLDER` sets the tab's folder root. `chroot --leave` returns to the
workspace. **Add name** creates files and places; **Places** manages the
enabled prefixes. See [the mobile workspace](mobile.md) for storage details.

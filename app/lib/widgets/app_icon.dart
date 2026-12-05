import 'package:flutter_svg/flutter_svg.dart';
import 'package:material_ui/material_ui.dart';

/// The line icons drawn in docs/design (24x24 grid, round caps and joins).
enum AppIconData {
  chats(
    '<path d="M4 4h10a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2H9l-4 3v-3H4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z"/>'
    '<path d="M19 9h1a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-1v3l-4-3h-3"/>',
  ),
  noPerson(
    '<circle cx="12" cy="8" r="4"/><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6"/><path d="M3 3l18 18"/>',
  ),
  phoneLock(
    '<rect x="6" y="2" width="12" height="20" rx="2.5"/>'
    '<rect x="9.5" y="11" width="5" height="4.5" rx="1"/><path d="M10.5 11V9.5a1.5 1.5 0 0 1 3 0V11"/>',
  ),
  shieldCheck('<path d="M12 2l8 3v6c0 5-3.5 9-8 11-4.5-2-8-6-8-11V5z"/><path d="M8.5 12l2.5 2.5 4.5-5"/>'),
  back('<path d="M9 6l6 6-6 6"/>'),
  forward('<path d="M15 6l-6 6 6 6"/>'),
  male('<circle cx="10" cy="14" r="6"/><path d="M14.5 9.5L20 4M15 4h5v5"/>'),
  female('<circle cx="12" cy="9" r="6"/><path d="M12 15v7M9 19h6"/>'),
  neutral('<circle cx="12" cy="12" r="8"/><path d="M8.5 12h7"/>'),
  info('<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/>'),
  venting(
    '<path d="M4 4h16a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-8l-5 4v-4H4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z"/>'
    '<path d="M12 13.5s-3.5-2-3.5-4.2a1.8 1.8 0 0 1 3.5-.7 1.8 1.8 0 0 1 3.5.7c0 2.2-3.5 4.2-3.5 4.2z"/>',
  ),
  opinion(
    '<path d="M9 18h6M10 21h4"/>'
    '<path d="M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.2 1 2.1h5c0-.9.4-1.6 1-2.1A6 6 0 0 0 12 3z"/>',
  ),
  boredom(
    '<path d="M4 9h12v6a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5z"/>'
    '<path d="M16 11h1.5a2.5 2.5 0 0 1 0 5H16"/><path d="M8 3v3M12 3v3"/>',
  ),
  advice('<circle cx="12" cy="12" r="9"/><path d="M15.5 8.5l-2 5-5 2 2-5z"/>'),
  search('<circle cx="11" cy="11" r="6"/><path d="M20 20l-4.5-4.5"/>'),
  check('<path d="M5 12l5 5 9-10"/>'),
  send('<path d="M20 12H5M11 6l-6 6 6 6"/>'),
  heart('<path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z"/>'),
  flag('<path d="M5 21V4M5 4h11l-2 4 2 4H5"/>'),
  lock('<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>'),
  block('<circle cx="12" cy="12" r="9"/><path d="M5.6 5.6l12.8 12.8"/>'),
  pause('<circle cx="12" cy="12" r="9"/><path d="M10 9v6M14 9v6"/>'),
  // Three filled dots: the options button of the chat header.
  dots(
    '<circle cx="12" cy="5" r="1.8" fill="#FFFFFF" stroke="none"/>'
    '<circle cx="12" cy="12" r="1.8" fill="#FFFFFF" stroke="none"/>'
    '<circle cx="12" cy="19" r="1.8" fill="#FFFFFF" stroke="none"/>',
  ),
  chatEnded('<path d="M4 4h16v12H8l-4 4z"/><path d="M9 10h6"/>'),
  // Bottom navigation, from docs/design/03-Home.html and 09-History.html.
  navHome('<path d="M3 11l9-7 9 7"/><path d="M5 10v10h14V10"/>'),
  navChats('<path d="M4 4h16v12H8l-4 4z"/>'),
  // The third tab: a person, in the same style.
  navAccount('<circle cx="12" cy="8" r="4"/><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6"/>'),
  copy('<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/>'),
  trash('<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>');

  const AppIconData(this.paths);
  final String paths;

  /// Arrows are drawn for right-to-left (Arabic). In a left-to-right layout they are mirrored,
  /// so "back" still points to the start of the line and "send" to its end.
  bool get followsDirection => this == back || this == forward || this == send;
}

class AppIcon extends StatelessWidget {
  const AppIcon(this.icon, {super.key, this.size = 24, this.color, this.strokeWidth = 1.8});

  final AppIconData icon;
  final double size;
  final Color? color;
  final double strokeWidth;

  @override
  Widget build(BuildContext context) {
    final svg =
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="#FFFFFF" '
        'stroke-width="$strokeWidth" stroke-linecap="round" stroke-linejoin="round">${icon.paths}</svg>';
    final picture = SvgPicture.string(
      svg,
      width: size,
      height: size,
      excludeFromSemantics: true,
      colorFilter: ColorFilter.mode(color ?? IconTheme.of(context).color ?? Colors.white, BlendMode.srcIn),
    );
    if (icon.followsDirection && Directionality.of(context) == TextDirection.ltr) {
      return Transform.flip(flipX: true, child: picture);
    }
    return picture;
  }
}

/// An icon centered in a rounded, tinted square, as used across the design.
class IconTile extends StatelessWidget {
  const IconTile(
    this.icon, {
    super.key,
    required this.size,
    required this.radius,
    required this.background,
    required this.color,
    required this.iconSize,
    this.border,
    this.circle = false,
    this.strokeWidth = 1.8,
  });

  final AppIconData icon;
  final double size;
  final double radius;
  final Color background;
  final Color color;
  final double iconSize;
  final Color? border;
  final bool circle;
  final double strokeWidth;

  @override
  Widget build(BuildContext context) {
    return Container(
      width: size,
      height: size,
      alignment: Alignment.center,
      decoration: BoxDecoration(
        color: background,
        shape: circle ? BoxShape.circle : BoxShape.rectangle,
        borderRadius: circle ? null : BorderRadius.circular(radius),
        border: border == null ? null : Border.all(color: border!),
      ),
      child: AppIcon(icon, size: iconSize, color: color, strokeWidth: strokeWidth),
    );
  }
}

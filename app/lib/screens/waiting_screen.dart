import 'dart:math' as math;

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../l10n/l10n.dart';
import '../models/conversation.dart';
import '../state/session.dart';
import '../theme/app_theme.dart';
import '../widgets/app_icon.dart';
import '../widgets/controls.dart';

/// 05 Waiting: in the queue until the server sends "matched".
class WaitingScreen extends ConsumerWidget {
  const WaitingScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = context.l10n;
    final state = ref.watch(sessionProvider);
    final session = ref.read(sessionProvider.notifier);
    final kind = state.request?.kind ?? ChatKind.boredom;
    final role = state.request?.role;

    return PopScope(
      canPop: false,
      onPopInvokedWithResult: (didPop, _) {
        if (!didPop) session.cancelSearch();
      },
      child: Scaffold(
        body: SafeArea(
          child: ScreenColumn(
            crossAxisAlignment: CrossAxisAlignment.center,
            children: [
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 6),
                decoration: BoxDecoration(
                  color: AppColors.surface,
                  borderRadius: BorderRadius.circular(999),
                  border: Border.all(color: AppColors.border),
                ),
                child: Text(
                  l10n.waitingChip(kind, role),
                  textAlign: TextAlign.center,
                  style: const TextStyle(fontSize: 13, color: AppColors.muted),
                ),
              ),
              const SizedBox(height: 72),
              const SearchRings(),
              const SizedBox(height: 36),
              Text(
                l10n.waitingTitle(kind, role),
                textAlign: TextAlign.center,
                style: const TextStyle(fontSize: 24, height: 1.4, fontWeight: FontWeight.w700),
              ),
              const SizedBox(height: 8),
              ConstrainedBox(
                constraints: const BoxConstraints(maxWidth: 300),
                child: Text(
                  state.online ? l10n.waitingSubtitle : l10n.waitingOffline,
                  textAlign: TextAlign.center,
                  style: const TextStyle(fontSize: 15, height: 1.7, color: AppColors.muted),
                ),
              ),
              const SizedBox(height: 32),
              Container(
                width: double.infinity,
                padding: const EdgeInsets.all(16),
                decoration: BoxDecoration(
                  color: AppColors.surface,
                  borderRadius: BorderRadius.circular(16),
                  border: Border.all(color: AppColors.border),
                ),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(l10n.beforeYouStart, style: TextStyle(fontSize: 15, fontWeight: FontWeight.w600)),
                    SizedBox(height: 10),
                    CheckTip(l10n.tipNoPersonalInfo),
                    SizedBox(height: 10),
                    CheckTip(l10n.tipCanEnd),
                  ],
                ),
              ),
              const Spacer(),
              const SizedBox(height: 24),
              SecondaryButton(label: l10n.cancelSearch, onPressed: session.cancelSearch),
            ],
          ),
        ),
      ),
    );
  }
}

/// The search icon inside rings. The rings pulse outward in a 2-second loop, staggered, and
/// the icon moves in a small orbit. With the system "reduce animations" setting on, it is the
/// static picture from the design and nothing moves.
class SearchRings extends StatefulWidget {
  const SearchRings({super.key});

  static const outerSize = 220.0;
  static const middleSize = 164.0;
  static const coreSize = 108.0;
  static const pulseCount = 3;
  static const orbitRadius = 5.0;

  @override
  State<SearchRings> createState() => _SearchRingsState();
}

class _SearchRingsState extends State<SearchRings> with SingleTickerProviderStateMixin {
  // One turn of the controller is one orbit of the icon (4 s) and two ring pulses (2 s each).
  late final AnimationController _controller = AnimationController(
    vsync: this,
    duration: const Duration(seconds: 4),
  );

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    final reduceMotion = MediaQuery.disableAnimationsOf(context);
    if (reduceMotion) {
      _controller.stop();
    } else if (!_controller.isAnimating) {
      _controller.repeat();
    }
  }

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final reduceMotion = MediaQuery.disableAnimationsOf(context);
    const icon = AppIcon(AppIconData.search, size: 44, color: AppColors.accent, strokeWidth: 1.6);

    return SizedBox.square(
      dimension: SearchRings.outerSize,
      child: Stack(
        alignment: Alignment.center,
        children: [
          if (reduceMotion) ...[
            const _Ring(key: Key('waiting-rings-static'), size: SearchRings.outerSize, color: AppColors.accentBorder),
            const _Ring(size: SearchRings.middleSize, color: AppColors.accentRing),
          ] else
            Positioned.fill(
              child: RepaintBoundary(
                child: CustomPaint(
                  key: const Key('waiting-pulse'),
                  painter: _PulsePainter(_controller),
                ),
              ),
            ),
          const _Ring(
            size: SearchRings.coreSize,
            color: AppColors.accent,
            fill: AppColors.accentTint,
            width: 1.5,
          ),
          if (reduceMotion)
            icon
          else
            AnimatedBuilder(
              animation: _controller,
              child: icon,
              builder: (context, child) {
                final angle = _controller.value * 2 * math.pi;
                return Transform.translate(
                  key: const Key('waiting-icon'),
                  offset: Offset(math.cos(angle), math.sin(angle)) * SearchRings.orbitRadius,
                  child: child,
                );
              },
            ),
        ],
      ),
    );
  }
}

class _Ring extends StatelessWidget {
  const _Ring({super.key, required this.size, required this.color, this.fill, this.width = 1});

  final double size;
  final Color color;
  final Color? fill;
  final double width;

  @override
  Widget build(BuildContext context) {
    return Container(
      width: size,
      height: size,
      decoration: BoxDecoration(
        color: fill,
        shape: BoxShape.circle,
        border: Border.all(color: color, width: width),
      ),
    );
  }
}

/// Rings that grow from the core circle to the outer edge while fading out.
class _PulsePainter extends CustomPainter {
  _PulsePainter(this.animation) : super(repaint: animation);

  final Animation<double> animation;

  @override
  void paint(Canvas canvas, Size size) {
    final center = size.center(Offset.zero);
    const start = SearchRings.coreSize / 2;
    const end = SearchRings.outerSize / 2;
    for (var i = 0; i < SearchRings.pulseCount; i++) {
      // Two pulses per controller turn, each ring a third of a loop behind the previous one.
      final progress = (animation.value * 2 + i / SearchRings.pulseCount) % 1.0;
      final eased = Curves.easeOut.transform(progress);
      final paint = Paint()
        ..style = PaintingStyle.stroke
        ..strokeWidth = 1.5
        ..color = AppColors.accent.withValues(alpha: 0.55 * (1 - progress));
      canvas.drawCircle(center, start + (end - start) * eased, paint);
    }
  }

  @override
  bool shouldRepaint(_PulsePainter oldDelegate) => oldDelegate.animation != animation;
}

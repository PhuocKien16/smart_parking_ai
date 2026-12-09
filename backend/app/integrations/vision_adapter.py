"""Opt-in adapter around legacy ai_server/alpr_engine.py.

Allows the backend to start cleanly in software-only mode without OpenCV,
PyTorch, EasyOCR, or physical camera hardware.
"""
import importlib.util
import sys
from pathlib import Path
from threading import Lock


class VisionAdapter:
    def __init__(self, settings):
        self.settings = settings
        self.engine = None
        self.lock = Lock()

    def start(self) -> None:
        if not self.settings.enable_camera:
            return
        source = Path(self.settings.ai_source_dir).resolve()
        config_path = source / 'config.py'
        engine_path = source / 'alpr_engine.py'
        if not config_path.exists() or not engine_path.exists():
            return
        spec = importlib.util.spec_from_file_location('legacy_ai_config', config_path)
        config_module = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(config_module)
        capture_dir = Path(__file__).resolve().parents[2] / '.runtime' / 'captures'
        capture_dir.mkdir(parents=True, exist_ok=True)
        config_module.CAPTURE_DIR = str(capture_dir)
        previous = sys.modules.get('config')
        sys.modules['config'] = config_module
        try:
            spec = importlib.util.spec_from_file_location('legacy_alpr_engine', engine_path)
            module = importlib.util.module_from_spec(spec)
            spec.loader.exec_module(module)
            self.engine = module.ALPREngine(config_module.CAMERA_SOURCE)
            self.engine.start()
        finally:
            if previous is None:
                sys.modules.pop('config', None)
            else:
                sys.modules['config'] = previous

    def recognize(self) -> dict:
        if self.engine is None:
            return {'success': False, 'confidence': 0.0, 'error': 'Camera AI chưa được bật.'}
        with self.lock:
            try:
                return self.engine.recognize_plate()
            except Exception:
                return {'success': False, 'confidence': 0.0, 'error': 'Camera AI nhận diện thất bại.'}

    def stop(self) -> None:
        if self.engine:
            self.engine.stop()

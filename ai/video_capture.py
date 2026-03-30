"""
video_capture.py
Handles webcam/video file/RTSP stream input with buffering and frame management.
"""

import cv2
import threading
import queue
import logging
import time

logger = logging.getLogger(__name__)


class VideoCapture:
    """
    Thread-safe video capture with internal frame buffer.
    Supports: webcam index, video file path, RTSP URL.
    """

    def __init__(self, source=0, buffer_size=2, target_fps=30, loop=True):
        """
        Args:
            source: int (webcam), str (file path / RTSP URL)
            buffer_size: number of frames to keep in the queue
            target_fps: target frame rate for processing
            loop: if True and source is a video file, loop back to start on end
        """
        self.source = source
        self.buffer_size = buffer_size
        self.target_fps = target_fps
        self.frame_interval = 1.0 / target_fps
        # Detect if the source is a local video file (not webcam index or RTSP)
        self.is_file = isinstance(source, str) and not source.lower().startswith("rtsp")
        self.loop = loop and self.is_file   # only loop for file sources
        self.finished = False               # True when a non-looping file ends

        self._cap = None
        self._queue = queue.Queue(maxsize=buffer_size)
        self._running = False
        self._thread = None
        self._lock = threading.Lock()

        self.frame_count = 0
        self.dropped_frames = 0
        self.last_fps_time = time.time()
        self.current_fps = 0.0

    def start(self):
        """Open capture device and start the reading thread."""
        self._cap = cv2.VideoCapture(self.source)
        if not self._cap.isOpened():
            raise RuntimeError(f"Cannot open video source: {self.source}")

        # Optimize buffer for low-latency
        self._cap.set(cv2.CAP_PROP_BUFFERSIZE, 1)

        width = int(self._cap.get(cv2.CAP_PROP_FRAME_WIDTH))
        height = int(self._cap.get(cv2.CAP_PROP_FRAME_HEIGHT))
        fps = self._cap.get(cv2.CAP_PROP_FPS) or self.target_fps
        
        # --- Prominent Startup Alert ---
        print("\n" + "*" * 50)
        print(f"* WEBCAM ALERT: Source {self.source} is now ACTIVE!".center(48) + " *")
        print(f"* Resolution: {width}x{height} | Target FPS: {fps:.1f}".center(48) + " *")
        print("*" * 50 + "\n")
        
        logger.info(f"Video source opened: {width}x{height} @ {fps:.1f}fps | source={self.source}")

        self._running = True
        self._thread = threading.Thread(target=self._reader, daemon=True)
        self._thread.start()
        return self

    def _reader(self):
        """Background thread: reads frames and pushes to queue."""
        last_read = time.time()
        while self._running:
            now = time.time()
            elapsed = now - last_read
            if elapsed < self.frame_interval:
                time.sleep(self.frame_interval - elapsed)

            ret, frame = self._cap.read()
            last_read = time.time()

            if not ret:
                if self.loop:
                    # Video file ended – loop back to the beginning
                    logger.info("Video file ended – looping back to start.")
                    self._cap.set(cv2.CAP_PROP_POS_FRAMES, 0)
                    continue
                else:
                    logger.warning("Frame read failed – source ended.")
                    self.finished = True
                    self._running = False
                    break

            # Drop old frame if buffer is full (keep freshest)
            if self._queue.full():
                try:
                    self._queue.get_nowait()
                    self.dropped_frames += 1
                except queue.Empty:
                    pass

            self._queue.put(frame)
            self.frame_count += 1

            # FPS calculation (rolling window)
            if self.frame_count % 30 == 0:
                elapsed = time.time() - self.last_fps_time
                self.current_fps = 30.0 / elapsed if elapsed > 0 else 0.0
                self.last_fps_time = time.time()

    def read(self, timeout=1.0):
        """
        Returns the most recent frame.
        Returns (True, frame) or (False, None).
        """
        try:
            frame = self._queue.get(timeout=timeout)
            return True, frame
        except queue.Empty:
            return False, None

    def get_stats(self):
        return {
            "frame_count": self.frame_count,
            "dropped_frames": self.dropped_frames,
            "current_fps": round(self.current_fps, 2),
            "is_running": self._running,
        }

    def stop(self):
        """Stop the reader thread and release the capture device."""
        self._running = False
        if self._thread:
            self._thread.join(timeout=3)
        if self._cap:
            self._cap.release()
        logger.info("VideoCapture stopped.")

    def __enter__(self):
        return self.start()

    def __exit__(self, *_):
        self.stop()


class MultiCameraCapture:
    """
    Manages multiple VideoCapture instances for multi-lane support.
    """

    def __init__(self, sources: list, **kwargs):
        self.cameras = [VideoCapture(src, **kwargs) for src in sources]
        self.num_cameras = len(sources)

    def start(self):
        for cam in self.cameras:
            cam.start()
        return self

    def read_all(self):
        """Read one frame from each camera. Returns list of (ret, frame)."""
        return [cam.read() for cam in self.cameras]

    def stop(self):
        for cam in self.cameras:
            cam.stop()

    def __enter__(self):
        return self.start()

    def __exit__(self, *_):
        self.stop()

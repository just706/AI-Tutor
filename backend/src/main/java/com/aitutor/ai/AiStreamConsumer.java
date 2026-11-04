package com.aitutor.ai;

/**
 * Receives one text fragment from an upstream streaming model response.
 */
@FunctionalInterface
public interface AiStreamConsumer {

    void accept(String fragment);

    default void status(String message) {}
}
